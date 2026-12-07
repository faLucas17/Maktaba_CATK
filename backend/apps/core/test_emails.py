import tempfile

from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.questions.models import Answer, Question
from apps.users.models import User

API = '/api/v1/'


@override_settings(
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}},
    FRONTEND_URL='https://baytalilmcatk.com',
    DEFAULT_FROM_EMAIL='Bayt Al-Ilm CATK <contactksji@gmail.com>',
    EMAIL_REPLY_TO='contactksji@gmail.com',
    QUESTIONS_NOTIFY_EMAIL='equipe@example.com',
    MEDIA_ROOT=tempfile.mkdtemp(),  # les fichiers de test ne vont pas dans backend/media
)
class AutomaticEmailsTests(TestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()  # remet à zéro les limites de requêtes entre les tests
        self.c = APIClient()

    def test_registration_sends_branded_welcome_with_link(self):
        r = self.c.post(API + 'auth/register/', {
            'email': 'awa@example.com', 'username': 'awa', 'password': 'Bayt-Al-Ilm-2026',
            'password_confirm': 'Bayt-Al-Ilm-2026',
        }, format='json')
        self.assertIn(r.status_code, (200, 201), r.content)
        self.assertEqual(len(mail.outbox), 1)
        m = mail.outbox[0]
        self.assertEqual(m.to, ['awa@example.com'])
        self.assertIn('Bienvenue', m.subject)
        self.assertIn('https://baytalilmcatk.com/verifier-email?token=', m.body)
        self.assertEqual(m.reply_to, ['contactksji@gmail.com'])
        html = m.alternatives[0][0]
        self.assertIn('https://baytalilmcatk.com/logo.png', html)
        self.assertIn('Confirmer mon email', html)

    def test_password_reset_then_changed_confirmation(self):
        User.objects.create_user(email='m@example.com', username='m', password='Ancien-mdp-2026')
        self.c.post(API + 'auth/reset-password/', {'email': 'm@example.com'}, format='json')
        self.assertEqual(len(mail.outbox), 1)
        body = mail.outbox[0].body
        token = body.split('token=')[1].split()[0]
        r = self.c.post(API + 'auth/reset-password/confirm/', {
            'token': token, 'new_password': 'Nouveau-mdp-2026', 'new_password_confirm': 'Nouveau-mdp-2026',
        }, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(len(mail.outbox), 2)
        self.assertIn('modifié', mail.outbox[1].subject)

    def test_visitor_question_sends_receipt_in_their_language_and_team_alert(self):
        r = self.c.post(API + 'questions/ask/', {
            'title': 'سؤال عن الزكاة', 'question': 'كيف أحسب زكاة الذهب؟', 'name': 'Moussa',
            'email': 'moussa@example.com', 'language': 'ar',
        }, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        tos = {tuple(m.to): m for m in mail.outbox}
        self.assertIn(('equipe@example.com',), tos)
        self.assertIn('/administration/questions/', tos[('equipe@example.com',)].body)
        receipt = tos[('moussa@example.com',)]
        self.assertIn('لقد استلمنا سؤالك', receipt.subject)
        self.assertIn('dir="rtl"', receipt.alternatives[0][0])

    def test_answer_notifies_the_person(self):
        admin = User.objects.create_user(email='a@example.com', username='a', password='x', role='admin')
        q = Question.objects.create(title_fr='Ma question', source='public', status='pending',
                                    submitter_name='Awa', submitter_email='awa@example.com', submitter_language='fr')
        c = APIClient()
        c.force_authenticate(admin)
        c.post(API + 'backoffice/answers/', {'question': str(q.pk), 'language': 'fr',
               'audio_file': SimpleUploadedFile('r.mp3', b'ID3', content_type='audio/mpeg')}, format='multipart')
        c.patch(API + f'backoffice/questions/{q.pk}/', {'is_published': True}, format='json')
        m = [m for m in mail.outbox if m.to == ['awa@example.com']]
        self.assertEqual(len(m), 1)
        self.assertIn('répondu', m[0].subject)
        self.assertIn(f'https://baytalilmcatk.com/questions/{q.pk}', m[0].body)
