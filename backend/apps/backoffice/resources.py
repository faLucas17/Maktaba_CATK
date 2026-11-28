"""
Déclaration de toutes les ressources gérables depuis l'espace Administration
de l'application. Reprend un par un les écrans de l'admin Django
(colonnes, filtres, recherche, formulaires, actions, sous-éléments).
"""
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.audios.models import Audio
from apps.categories.models import Category
from apps.documents.models import Document
from apps.questions.models import Answer, Question
from apps.teachings.models import Tag, Teaching
from apps.users.models import (
    Badge,
    Collection,
    CollectionItem,
    Favorite,
    Payment,
    Subscription,
    SubscriptionPlan,
    SupportContribution,
    User,
    UserActivity,
    UserBadge,
    UserPreference,
)
from apps.users.services import safe_send_mail
from apps.videos.models import Video

from .registry import Action, Inline, Resource, register

CONTENUS = 'Contenus'
QUESTIONS = 'Questions / Réponses'
COMPTES = 'Utilisateurs'
FINANCES = 'Abonnements et dons'

TITLES = ('Titre', ['title_fr', 'title_en', 'title_ar'])
DESCRIPTIONS = ('Description', ['description_fr', 'description_en', 'description_ar'])


# ============================================================================ outils communs
def _is_super(user):
    return bool(user.is_superuser or getattr(user, 'role', '') == 'superadmin')


def _set(field, value):
    def handler(qs, request):
        return qs.update(**{field: value})
    return handler


def _publish_actions(field='is_published'):
    return [
        Action('publish', 'Publier', _set(field, True), icon='eye'),
        Action('unpublish', 'Dépublier', _set(field, False), icon='eye-off'),
    ]


def _media_info(uploaded):
    """Taille et durée d'un fichier audio envoyé (durée lue avec mutagen si possible)."""
    size, duration = getattr(uploaded, 'size', None), None
    try:
        import mutagen
        uploaded.seek(0)
        info = mutagen.File(uploaded)
        if info is not None and getattr(info, 'info', None) and getattr(info.info, 'length', None):
            duration = timedelta(seconds=round(info.info.length))
        uploaded.seek(0)
    except Exception:  # noqa: BLE001
        pass
    return size, duration


# ============================================================================ enseignements
def teaching_before_save(obj, data, request, created):
    changed = False
    if created and not obj.author_id:
        obj.author = request.user
        changed = True
    if obj.status == Teaching.STATUS_PUBLISHED and not obj.published_at:
        obj.published_at = timezone.now()
        changed = True
    return changed


def publish_teachings(qs, request):
    n = qs.filter(published_at__isnull=True).update(status=Teaching.STATUS_PUBLISHED, published_at=timezone.now())
    return n + qs.exclude(status=Teaching.STATUS_PUBLISHED).update(status=Teaching.STATUS_PUBLISHED)


register(Resource(
    key='teachings', model=Teaching, group=CONTENUS, icon='book-open',
    list_display=['title_fr', 'category', 'language', 'status', 'views_count', 'downloads_count', 'is_featured', 'published_at'],
    list_filter=['status', 'language', 'category', 'is_featured'],
    search_fields=['title_fr', 'title_en', 'title_ar', 'description_fr'],
    fieldsets=[
        TITLES, DESCRIPTIONS,
        ('Résumé', ['summary_fr', 'summary_en', 'summary_ar'], True),
        ('Classement', ['category', 'language', 'author', 'status', 'tags', 'is_featured']),
        ('Fichiers', ['cover_image', 'pdf_file']),
        ('Statistiques', ['views_count', 'downloads_count', 'published_at'], True),
        ('Horodatage', ['id', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'views_count', 'downloads_count', 'created_at', 'updated_at'],
    actions=[
        Action('publish', 'Publier', publish_teachings, icon='eye'),
        Action('archive', 'Archiver', _set('status', Teaching.STATUS_ARCHIVED), icon='archive'),
        Action('feature', 'Mettre en vedette', _set('is_featured', True), icon='star'),
        Action('unfeature', 'Retirer de la vedette', _set('is_featured', False), icon='star-off'),
    ],
    before_save=teaching_before_save,
))

register(Resource(
    key='tags', model=Tag, group=CONTENUS, icon='tag', label='Mot-clé', label_plural='Mots-clés',
    list_display=['name', 'slug'], search_fields=['name'],
    fieldsets=[('Mot-clé', ['name', 'slug'])], prepopulated={'slug': 'name'},
))


# ============================================================================ audios
def audio_before_save(obj, data, request, created):
    uploaded = data.get('audio_file')
    if uploaded is None or isinstance(uploaded, str):
        return False
    size, duration = _media_info(uploaded)
    obj.file_size = size or obj.file_size
    if duration and not data.get('duration'):
        obj.duration = duration
    return True


register(Resource(
    key='audios', model=Audio, group=CONTENUS, icon='headphones',
    list_display=['title_fr', 'category', 'language', 'duration', 'plays_count', 'is_published', 'created_at'],
    list_filter=['language', 'category', 'is_published'],
    search_fields=['title_fr', 'title_en', 'title_ar'],
    fieldsets=[
        TITLES, DESCRIPTIONS,
        ('Fichier audio', ['audio_file', 'cover_image', 'duration']),
        ('Classement', ['category', 'language', 'is_published']),
        ('Statistiques', ['file_size', 'plays_count', 'downloads_count', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'file_size', 'plays_count', 'downloads_count', 'created_at', 'updated_at'],
    help_texts={'duration': 'Laissez vide : la durée est calculée automatiquement à partir du fichier audio.'},
    actions=_publish_actions(),
    before_save=audio_before_save,
))


# ============================================================================ émissions (vidéos YouTube)
def video_before_save(obj, data, request, created):
    if 'youtube_url' in data and 'thumbnail_url' not in data:
        obj.thumbnail_url = ''  # régénérée par Video.save() à partir de la nouvelle URL
        return True
    return False


register(Resource(
    key='videos', model=Video, group=CONTENUS, icon='video', label='Émission', label_plural='Émissions',
    list_display=['title_fr', 'category', 'theme', 'youtube_id', 'views_count', 'is_published', 'published_at'],
    list_filter=['category', 'theme', 'is_published'],
    list_editable=['theme'],
    search_fields=['title_fr', 'title_en', 'title_ar', 'youtube_id'],
    fieldsets=[
        TITLES, DESCRIPTIONS,
        ('Vidéo YouTube', ['youtube_url', 'youtube_id', 'thumbnail_url', 'duration']),
        ('Classement', ['category', 'theme', 'published_at', 'is_published']),
        ('Informations', ['id', 'views_count', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'youtube_id', 'thumbnail_url', 'views_count', 'created_at', 'updated_at'],
    widgets={'thumbnail_url': 'image_url'},
    actions=_publish_actions(),
    before_save=video_before_save,
))


# ============================================================================ documents
def document_before_save(obj, data, request, created):
    changed = False
    if created and not obj.author_id:
        obj.author = request.user
        changed = True
    uploaded = data.get('file')
    if uploaded is not None and not isinstance(uploaded, str):
        obj.file_size = getattr(uploaded, 'size', None)
        changed = True
    return changed


register(Resource(
    key='documents', model=Document, group=CONTENUS, icon='file-text',
    list_display=['title_fr', 'document_type', 'category', 'language', 'is_published', 'downloads_count', 'created_at'],
    list_filter=['document_type', 'language', 'category', 'is_published'],
    search_fields=['title_fr', 'title_en', 'title_ar'],
    fieldsets=[
        TITLES, DESCRIPTIONS,
        ('Fichier', ['file', 'cover_image', 'pages_count']),
        ('Classement', ['document_type', 'category', 'language', 'author', 'is_published', 'published_at']),
        ('Statistiques', ['file_size', 'downloads_count', 'views_count', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'file_size', 'downloads_count', 'views_count', 'created_at', 'updated_at'],
    actions=_publish_actions(),
    before_save=document_before_save,
))


# ============================================================================ catégories
register(Resource(
    key='categories', model=Category, group=CONTENUS, icon='folder-tree',
    list_display=['name_fr', 'name_en', 'slug', 'icon', 'parent', 'order', 'is_active'],
    list_filter=['is_active', 'parent'],
    search_fields=['name_fr', 'name_en', 'slug'],
    ordering=['order', 'name_fr'],
    fieldsets=[
        ('Nom', ['name_fr', 'name_en', 'name_ar', 'slug']),
        ('Description', ['description_fr', 'description_en', 'description_ar'], True),
        ('Apparence et classement', ['icon', 'color', 'parent', 'order', 'is_active']),
        ('Horodatage', ['id', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'created_at', 'updated_at'],
    prepopulated={'slug': 'name_fr'},
    widgets={'color': 'color'},
    inlines=[Inline('categories', 'parent', 'Sous-catégories')],
    actions=[
        Action('activate', 'Activer', _set('is_active', True), icon='check'),
        Action('deactivate', 'Désactiver', _set('is_active', False), icon='x'),
    ],
))


# ============================================================================ questions / réponses
def finalize_question(question):
    """Publiée + au moins une réponse => « Répondue » et le demandeur est prévenu par email."""
    if question.is_published and question.status == Question.STATUS_PENDING and question.answers.exists():
        question.status = Question.STATUS_ANSWERED
        question.save(update_fields=['status'])
        if question.submitter_email:
            url = f'{settings.FRONTEND_URL}/questions/{question.id}'
            safe_send_mail(
                'Votre question a reçu une réponse - Bayt Al-Ilm CATK',
                f'Assalamou aleykoum {question.submitter_name or ""},\n\n'
                f'Le Professeur a répondu à votre question « {question.title_fr} ».\n'
                f'Écoutez / lisez la réponse ici : {url}\n\nBayt Al-Ilm CATK',
                [question.submitter_email],
            )
        return True
    return False


def question_after_save(obj, request, created):
    finalize_question(obj)


def publish_questions(qs, request):
    n = qs.update(is_published=True)
    for q in qs.filter(status=Question.STATUS_PENDING):
        finalize_question(q)
    return n


register(Resource(
    key='questions', model=Question, group=QUESTIONS, icon='help-circle',
    list_display=['title_fr', 'source', 'status', 'submitter_name', 'category', 'is_published', 'views_count', 'created_at'],
    list_filter=['source', 'status', 'is_published', 'category'],
    search_fields=['title_fr', 'title_en', 'title_ar', 'keywords', 'submitter_name', 'submitter_email'],
    quick_filters=[
        {'label': 'Questions de visiteurs en attente', 'params': {'source': 'public', 'status': 'pending'}},
        {'label': 'Non publiées', 'params': {'is_published': 'false'}},
    ],
    fieldsets=[
        ('Question', ['title_fr', 'title_en', 'title_ar', 'question_fr', 'question_en', 'question_ar']),
        ('Classement', ['category', 'keywords', 'is_published', 'status']),
        ('Demandeur (questions envoyées depuis le site)',
         ['source', 'submitted_by', 'submitter_name', 'submitter_email', 'submitter_language'], True),
        ('Informations', ['id', 'views_count', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'views_count', 'created_at', 'updated_at', 'submitted_by'],
    inlines=[Inline('answers', 'question', 'Réponses du Professeur')],
    actions=[
        Action('publish', 'Publier', publish_questions, icon='eye'),
        Action('unpublish', 'Dépublier', _set('is_published', False), icon='eye-off'),
        Action('reject', 'Rejeter (hors sujet / spam)',
               lambda qs, r: qs.update(is_published=False, status=Question.STATUS_REJECTED),
               confirm='Rejeter les questions sélectionnées ? Elles ne seront pas publiées.', icon='ban'),
    ],
    after_save=question_after_save,
))


def answer_before_save(obj, data, request, created):
    uploaded = data.get('audio_file')
    if uploaded is None or isinstance(uploaded, str):
        return False
    _size, duration = _media_info(uploaded)
    if duration and not data.get('duration'):
        obj.duration = duration
        return True
    return False


register(Resource(
    key='answers', model=Answer, group=QUESTIONS, icon='message-square',
    list_display=['question', 'language', 'duration', 'created_at'],
    list_filter=['language'],
    search_fields=['transcript_fr', 'transcript_en', 'question__title_fr'],
    fieldsets=[
        ('Réponse', ['question', 'language', 'audio_file', 'duration']),
        ('Transcription', ['transcript_fr', 'transcript_en', 'transcript_ar']),
        ('Horodatage', ['id', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'created_at', 'updated_at'],
    help_texts={'duration': 'Laissez vide : la durée est calculée automatiquement à partir du fichier audio.'},
    before_save=answer_before_save,
    after_save=lambda obj, request, created: finalize_question(obj.question),
))


# ============================================================================ utilisateurs
def user_validate(instance, data, request):
    me = request.user
    sup = _is_super(me)
    if data.get('__delete__'):
        if instance.pk == me.pk:
            raise ValidationError({'detail': 'Vous ne pouvez pas supprimer votre propre compte.'})
        if _is_super(instance) and not sup:
            raise PermissionDenied('Seul un super administrateur peut supprimer ce compte.')
        return
    if instance is not None and _is_super(instance) and not sup:
        raise PermissionDenied('Seul un super administrateur peut modifier ce compte.')
    wants_power = (
        data.get('role') in (User.ROLE_ADMIN, User.ROLE_SUPERADMIN)
        or data.get('is_staff') is True or data.get('is_superuser') is True
    )
    current_power = instance is not None and (instance.role in (User.ROLE_ADMIN, User.ROLE_SUPERADMIN) or instance.is_staff)
    if wants_power and not sup and not current_power:
        raise PermissionDenied('Seul un super administrateur peut nommer un administrateur.')
    if 'is_superuser' in data and not sup and bool(data['is_superuser']) != bool(getattr(instance, 'is_superuser', False)):
        raise PermissionDenied('Seul un super administrateur peut changer ce droit.')
    if instance is not None and instance.pk == me.pk:
        if data.get('is_active') is False:
            raise ValidationError({'is_active': ['Vous ne pouvez pas désactiver votre propre compte.']})
        if 'role' in data and data['role'] not in (User.ROLE_ADMIN, User.ROLE_SUPERADMIN) and not me.is_superuser:
            raise ValidationError({'role': ['Vous ne pouvez pas retirer vos propres droits d\'administration.']})
    password = data.get('password') or ''
    if instance is None and not password:
        raise ValidationError({'password': ['Le mot de passe est obligatoire pour créer un compte.']})
    if password:
        try:
            validate_password(password, user=instance)
        except DjangoValidationError as exc:
            raise ValidationError({'password': list(exc.messages)}) from exc


def user_before_save(obj, data, request, created):
    password = data.get('password')
    if password:
        obj.set_password(password)
        return True
    return False


def make_admin(qs, request):
    if not _is_super(request.user):
        raise PermissionDenied('Seul un super administrateur peut nommer un administrateur.')
    return qs.update(role=User.ROLE_ADMIN)


def logout_everywhere(qs, request):
    from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
    n = 0
    for token in OutstandingToken.objects.filter(user__in=qs):
        _, made = BlacklistedToken.objects.get_or_create(token=token)
        n += int(made)
    return qs.count()


def deactivate_users(qs, request):
    return qs.exclude(pk=request.user.pk).exclude(is_superuser=True).update(is_active=False)


register(Resource(
    key='users', model=User, group=COMPTES, icon='users',
    list_display=['email', 'username', 'first_name', 'last_name', 'role', 'is_active', 'is_email_verified', 'created_at'],
    list_filter=['role', 'is_email_verified', 'is_active', 'is_staff'],
    search_fields=['email', 'username', 'first_name', 'last_name', 'phone', 'country'],
    ordering=['-created_at'],
    fieldsets=[
        ('Compte', ['email', 'username', 'password']),
        ('Informations personnelles', ['first_name', 'last_name', 'phone', 'country', 'preferred_language', 'bio', 'avatar']),
        ('Droits', ['role', 'is_active', 'is_email_verified', 'is_staff', 'is_superuser']),
        ('Dates', ['last_login', 'date_joined', 'created_at', 'updated_at'], True),
    ],
    readonly=['id', 'last_login', 'date_joined', 'created_at', 'updated_at'],
    extra_fields={'password': {
        'label': 'Mot de passe', 'type': 'password', 'readonly': False, 'required': False,
        'required_on_create': True,
        'help_text': 'Obligatoire à la création. En modification : laisser vide pour garder le mot de passe actuel.',
    }},
    actions=[
        Action('make_member', 'Passer en Membre', _set('role', User.ROLE_MEMBER), icon='user'),
        Action('make_admin', 'Promouvoir en Admin', make_admin,
               confirm='Ces comptes auront accès à tout l\'espace Administration. Continuer ?', icon='shield'),
        Action('verify_email', 'Marquer l\'email comme vérifié', _set('is_email_verified', True), icon='mail-check'),
        Action('activate', 'Activer les comptes', _set('is_active', True), icon='check'),
        Action('deactivate', 'Désactiver les comptes', deactivate_users,
               confirm='Ces personnes ne pourront plus se connecter. Continuer ?', destructive=True, icon='user-x'),
        Action('logout', 'Déconnecter de tous les appareils', logout_everywhere, icon='log-out'),
    ],
    labels={
        'username': "Nom d'utilisateur", 'first_name': 'Prénom', 'last_name': 'Nom',
        'is_active': 'Compte actif (peut se connecter)', 'is_staff': 'Accès à l\'admin Django (secours)',
        'is_superuser': 'Super utilisateur (tous les droits)', 'last_login': 'Dernière connexion',
        'date_joined': "Date d'inscription",
    },
    validate=user_validate,
    before_save=user_before_save,
))

register(Resource(
    key='user-preferences', model=UserPreference, group=COMPTES, icon='settings',
    label='Préférence', label_plural='Préférences',
    list_display=['user', 'preferred_language', 'email_notifications', 'push_notifications', 'in_app_notifications', 'updated_at'],
    list_filter=['preferred_language', 'email_notifications', 'push_notifications', 'in_app_notifications', 'dark_mode'],
    search_fields=['user__email', 'user__username'],
    fieldsets=[('Préférences', ['user', 'preferred_language', 'email_notifications', 'push_notifications',
                                'in_app_notifications', 'dark_mode', 'updated_at'])],
))

register(Resource(
    key='favorites', model=Favorite, group=COMPTES, icon='heart', label='Favori', label_plural='Favoris',
    list_display=['user', 'content_type', 'content_id', 'title', 'created_at'],
    list_filter=['content_type'], search_fields=['user__email', 'title'],
    fieldsets=[('Favori', ['user', 'content_type', 'content_id', 'title', 'created_at'])],
))

register(Resource(
    key='collections', model=Collection, group=COMPTES, icon='library', label='Collection', label_plural='Collections',
    list_display=['name', 'user', 'is_private', 'updated_at'],
    list_filter=['is_private'], search_fields=['name', 'user__email'],
    fieldsets=[('Collection', ['user', 'name', 'description', 'is_private', 'created_at', 'updated_at'])],
    inlines=[Inline('collection-items', 'collection', 'Éléments de la collection')],
))

register(Resource(
    key='collection-items', model=CollectionItem, group=COMPTES, icon='list', in_menu=False,
    label='Élément de collection', label_plural='Éléments de collection',
    list_display=['title', 'content_type', 'content_id', 'added_at'],
    search_fields=['title'],
    fieldsets=[('Élément', ['collection', 'content_type', 'content_id', 'title', 'added_at'])],
))

register(Resource(
    key='activities', model=UserActivity, group=COMPTES, icon='activity', label='Activité', label_plural='Activités',
    list_display=['user', 'action', 'content_type', 'search_query', 'created_at'],
    list_filter=['action', 'content_type'], search_fields=['user__email', 'search_query'],
    fieldsets=[('Activité', ['user', 'action', 'content_type', 'content_id', 'search_query', 'metadata', 'created_at'])],
))

register(Resource(
    key='badges', model=Badge, group=COMPTES, icon='award', label='Badge', label_plural='Badges',
    list_display=['name', 'code', 'icon', 'is_active'],
    list_filter=['is_active'], search_fields=['name', 'code'],
    fieldsets=[('Badge', ['code', 'name', 'icon', 'description', 'is_active'])],
))

register(Resource(
    key='user-badges', model=UserBadge, group=COMPTES, icon='medal',
    label='Badge attribué', label_plural='Badges attribués',
    list_display=['user', 'badge', 'awarded_at'],
    list_filter=['badge'], search_fields=['user__email', 'badge__name'],
    fieldsets=[('Attribution', ['user', 'badge', 'awarded_at'])],
))


# ============================================================================ abonnements et dons
register(Resource(
    key='subscription-plans', model=SubscriptionPlan, group=FINANCES, icon='layers',
    label='Formule', label_plural='Formules d\'abonnement',
    list_display=['name', 'code', 'price', 'currency', 'duration_days', 'is_active'],
    list_filter=['code', 'currency', 'is_active'], search_fields=['name', 'code'],
    fieldsets=[('Formule', ['code', 'name', 'description', 'price', 'currency', 'duration_days', 'is_active']),
               ('Horodatage', ['created_at', 'updated_at'], True)],
))

register(Resource(
    key='subscriptions', model=Subscription, group=FINANCES, icon='repeat',
    label='Abonnement', label_plural='Abonnements',
    list_display=['user', 'plan', 'status', 'start_date', 'end_date', 'auto_renewal'],
    list_filter=['status', 'auto_renewal', 'plan'], search_fields=['user__email', 'plan__name'],
    fieldsets=[('Abonnement', ['user', 'plan', 'status', 'start_date', 'end_date', 'auto_renewal']),
               ('Horodatage', ['created_at', 'updated_at'], True)],
))

register(Resource(
    key='payments', model=Payment, group=FINANCES, icon='credit-card', label='Paiement', label_plural='Paiements',
    list_display=['reference', 'user', 'amount', 'currency', 'payment_method', 'status', 'paid_at'],
    list_filter=['status', 'payment_method', 'currency'], search_fields=['reference', 'user__email'],
    fieldsets=[('Paiement', ['reference', 'user', 'subscription', 'amount', 'currency', 'payment_method', 'status', 'paid_at', 'invoice']),
               ('Horodatage', ['created_at'], True)],
))

register(Resource(
    key='support-contributions', model=SupportContribution, group=FINANCES, icon='hand-heart',
    label='Contribution', label_plural='Contributions de soutien',
    list_display=['user', 'contribution_type', 'amount', 'currency', 'status', 'created_at'],
    list_filter=['contribution_type', 'status', 'currency'], search_fields=['user__email'],
    fieldsets=[('Contribution', ['user', 'contribution_type', 'amount', 'currency', 'status', 'payment_method', 'receipt']),
               ('Horodatage', ['created_at'], True)],
))
