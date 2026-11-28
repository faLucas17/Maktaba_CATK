import shutil
import tempfile

from django.contrib.admin.models import LogEntry
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.categories.models import Category
from apps.questions.models import Answer, Question
from apps.teachings.models import Teaching
from apps.users.models import User
from apps.videos.models import Video

from .registry import REGISTRY

MEDIA = tempfile.mkdtemp()
B = '/api/v1/backoffice/'


@override_settings(MEDIA_ROOT=MEDIA, EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class BackofficeTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.admin = User.objects.create_user(email='admin@x.sn', username='admin', password='Motdepasse-123', role='admin')
        self.member = User.objects.create_user(email='m@x.sn', username='m', password='Motdepasse-123', role='member')
        self.root = User.objects.create_superuser(email='root@x.sn', username='root', password='Motdepasse-123')
        self.cat = Category.objects.create(name_fr='Fiqh', slug='fiqh')
        self.c = APIClient()
        self.c.force_authenticate(self.admin)

    # -- accès
    def test_access_denied_for_members_and_visitors(self):
        anon = APIClient()
        self.assertEqual(anon.get(B + 'meta/').status_code, 401)
        m = APIClient()
        m.force_authenticate(self.member)
        self.assertEqual(m.get(B + 'teachings/').status_code, 403)
        self.assertEqual(m.get(B + 'dashboard/').status_code, 403)

    def test_superuser_without_role_has_access(self):
        c = APIClient()
        c.force_authenticate(self.root)
        self.assertEqual(c.get(B + 'meta/').status_code, 200)

    def test_every_resource_lists_and_describes(self):
        meta = self.c.get(B + 'meta/').json()
        keys = {r['key'] for r in meta['resources']}
        self.assertEqual(keys, set(REGISTRY))
        for key in REGISTRY:
            r = self.c.get(B + f'{key}/')
            self.assertEqual(r.status_code, 200, key)
            self.assertIn('results', r.json())
        self.assertEqual(self.c.get(B + 'dashboard/').status_code, 200)

    # -- CRUD + fichiers
    def test_create_teaching_with_files_tags_and_log(self):
        tag = self.c.post(B + 'tags/', {'name': 'Zakat', 'slug': 'zakat'}, format='json').json()
        pdf = SimpleUploadedFile('cours.pdf', b'%PDF-1.4 test', content_type='application/pdf')
        r = self.c.post(B + 'teachings/', {
            'title_fr': 'La zakat', 'category': str(self.cat.pk), 'language': 'fr',
            'status': 'published', 'tags': [tag['pk']], 'pdf_file': pdf, 'is_featured': 'true',
        }, format='multipart')
        self.assertEqual(r.status_code, 201, r.content)
        t = Teaching.objects.get(pk=r.json()['pk'])
        self.assertTrue(t.pdf_file.name.endswith('.pdf'))
        self.assertIsNotNone(t.published_at)
        self.assertEqual(t.author, self.admin)
        self.assertTrue(t.is_featured)
        self.assertEqual(list(t.tags.values_list('name', flat=True)), ['Zakat'])
        self.assertEqual(r.json()['category_label'], 'Fiqh')
        self.assertTrue(LogEntry.objects.filter(object_id=str(t.pk)).exists())
        # modification partielle : on garde le PDF, on vide les mots-clés
        r = self.c.patch(B + f'teachings/{t.pk}/', {'title_fr': 'La zakat (2)', 'tags': []}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        t.refresh_from_db()
        self.assertEqual(t.tags.count(), 0)
        self.assertTrue(t.pdf_file)
        # suppression du fichier
        r = self.c.patch(B + f'teachings/{t.pk}/', {'pdf_file__clear': '1'}, format='multipart')
        t.refresh_from_db()
        self.assertFalse(t.pdf_file)

    def test_validation_errors_are_returned(self):
        r = self.c.post(B + 'teachings/', {'title_fr': ''}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('title_fr', r.json())

    def test_filters_search_and_choices(self):
        Video.objects.create(title_fr='Soufisme 1', youtube_url='https://youtu.be/abcdefghijk', theme=self.cat)
        Video.objects.create(title_fr='Autre', is_published=False)
        self.assertEqual(self.c.get(B + 'videos/?is_published=false').json()['count'], 1)
        self.assertEqual(self.c.get(B + 'videos/?search=soufisme').json()['count'], 1)
        self.assertEqual(self.c.get(B + f'videos/?theme={self.cat.pk}').json()['count'], 1)
        ch = self.c.get(B + 'categories/choices/?search=fiq').json()
        self.assertEqual(ch[0]['label'], 'Fiqh')

    def test_video_thumbnail_regenerated_when_url_changes(self):
        v = Video.objects.create(title_fr='V', youtube_url='https://youtu.be/abcdefghijk')
        self.c.patch(B + f'videos/{v.pk}/', {'youtube_url': 'https://www.youtube.com/watch?v=ZYXWVUTSRQP'}, format='json')
        v.refresh_from_db()
        self.assertEqual(v.youtube_id, 'ZYXWVUTSRQP')
        self.assertIn('ZYXWVUTSRQP', v.thumbnail_url)

    # -- actions groupées
    def test_bulk_publish_and_delete(self):
        ids = [str(Teaching.objects.create(title_fr=f'T{i}').pk) for i in range(3)]
        r = self.c.post(B + 'teachings/bulk/', {'action': 'publish', 'ids': ids}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(Teaching.objects.filter(status='published', published_at__isnull=False).count(), 3)
        r = self.c.post(B + 'teachings/bulk/', {'action': 'delete', 'ids': ids[:2]}, format='json')
        self.assertEqual(r.json()['count'], 2)
        self.assertEqual(Teaching.objects.count(), 1)

    # -- questions : réponse + email au demandeur
    def test_answer_publishes_and_notifies_submitter(self):
        q = Question.objects.create(title_fr='Ma question', source='public', status='pending',
                                    submitter_name='Awa', submitter_email='awa@x.sn', category=self.cat)
        pending = self.c.get(B + 'questions/?source=public&status=pending').json()
        self.assertEqual(pending['count'], 1)
        audio = SimpleUploadedFile('rep.ogg', b'OggS fake', content_type='audio/ogg')
        r = self.c.post(B + 'answers/', {'question': str(q.pk), 'language': 'fr', 'audio_file': audio,
                                         'transcript_fr': 'Réponse'}, format='multipart')
        self.assertEqual(r.status_code, 201, r.content)
        q.refresh_from_db()
        self.assertEqual(q.status, 'pending')  # pas encore publiée
        self.assertEqual(self.c.get(B + f'answers/?question={q.pk}').json()['count'], 1)
        r = self.c.patch(B + f'questions/{q.pk}/', {'is_published': True}, format='json')
        q.refresh_from_db()
        self.assertEqual(q.status, 'answered')
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('awa@x.sn', mail.outbox[0].to)

    def test_reject_action(self):
        q = Question.objects.create(title_fr='Spam', source='public', status='pending')
        self.c.post(B + 'questions/bulk/', {'action': 'reject', 'ids': [str(q.pk)]}, format='json')
        q.refresh_from_db()
        self.assertEqual(q.status, 'rejected')

    # -- utilisateurs : règles de sécurité
    def test_user_creation_requires_strong_password(self):
        r = self.c.post(B + 'users/', {'email': 'n@x.sn', 'username': 'n'}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.c.post(B + 'users/', {'email': 'n@x.sn', 'username': 'n', 'password': '123'}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.c.post(B + 'users/', {'email': 'n@x.sn', 'username': 'n', 'password': 'Bayt-Al-Ilm-2026', 'role': 'member'}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        self.assertTrue(User.objects.get(email='n@x.sn').check_password('Bayt-Al-Ilm-2026'))
        self.assertNotIn('password', r.json())

    def test_admin_cannot_escalate_or_touch_superuser(self):
        r = self.c.patch(B + f'users/{self.member.pk}/', {'role': 'admin'}, format='json')
        self.assertEqual(r.status_code, 403)
        r = self.c.patch(B + f'users/{self.member.pk}/', {'is_superuser': True}, format='json')
        self.assertEqual(r.status_code, 403)
        r = self.c.patch(B + f'users/{self.root.pk}/', {'first_name': 'X'}, format='json')
        self.assertEqual(r.status_code, 403)
        r = self.c.post(B + 'users/bulk/', {'action': 'make_admin', 'ids': [str(self.member.pk)]}, format='json')
        self.assertEqual(r.status_code, 403)
        r = self.c.delete(B + f'users/{self.admin.pk}/')
        self.assertEqual(r.status_code, 400)
        # le super administrateur, lui, peut
        c = APIClient()
        c.force_authenticate(self.root)
        r = c.patch(B + f'users/{self.member.pk}/', {'role': 'admin'}, format='json')
        self.assertEqual(r.status_code, 200)

    def test_user_password_change_keeps_old_when_empty(self):
        self.c.patch(B + f'users/{self.member.pk}/', {'first_name': 'Awa', 'password': ''}, format='json')
        self.member.refresh_from_db()
        self.assertTrue(self.member.check_password('Motdepasse-123'))
        self.c.patch(B + f'users/{self.member.pk}/', {'password': 'Nouveau-mdp-2026'}, format='json')
        self.member.refresh_from_db()
        self.assertTrue(self.member.check_password('Nouveau-mdp-2026'))

    def test_me_exposes_admin_flag(self):
        c = APIClient()
        c.force_authenticate(self.admin)
        self.assertTrue(c.get('/api/v1/users/me/').json()['can_access_admin'])
        c.force_authenticate(self.member)
        self.assertFalse(c.get('/api/v1/users/me/').json()['can_access_admin'])

    def test_log_lists_only_real_changes(self):
        t = Teaching.objects.create(title_fr='Avant', category=self.cat)
        self.c.patch(B + f'teachings/{t.pk}/', {'title_fr': 'Après', 'language': 'fr', 'category': str(self.cat.pk)}, format='json')
        entry = LogEntry.objects.filter(object_id=str(t.pk)).latest('action_time')
        self.assertEqual(entry.change_message, 'Modifié : titre (français)')

    def test_logs_endpoint(self):
        self.c.post(B + 'tags/', {'name': 'Hajj', 'slug': 'hajj'}, format='json')
        r = self.c.get(B + 'logs/').json()
        self.assertEqual(r['results'][0]['action'], 'ajout')
        self.assertEqual(r['results'][0]['resource'], 'tags')
