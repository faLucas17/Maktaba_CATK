"""
Registre du back-office : l'équivalent des classes ModelAdmin de Django.

Chaque ressource décrit ce que l'espace « Administration » de l'application
doit afficher (colonnes, filtres, recherche, formulaire, actions groupées,
sous-éléments). Le frontend lit ces descriptions via /api/v1/backoffice/meta/
et construit les écrans automatiquement : ajouter un modèle ici suffit pour
qu'il soit gérable depuis l'application.
"""
from dataclasses import dataclass, field
from typing import Callable, Optional

from django.db import models

REGISTRY: dict = {}


@dataclass
class Action:
    """Action groupée (équivalent des « actions » de l'admin Django)."""
    name: str
    label: str
    handler: Callable  # handler(queryset, request) -> int (nombre d'éléments traités)
    confirm: Optional[str] = None
    destructive: bool = False
    icon: str = 'zap'


@dataclass
class Inline:
    """Sous-éléments modifiables dans la fiche du parent (équivalent des inlines)."""
    resource: str
    fk: str
    label: str


@dataclass
class Resource:
    key: str
    model: type
    group: str
    icon: str = 'file'
    label: Optional[str] = None
    label_plural: Optional[str] = None
    list_display: list = field(default_factory=list)
    list_filter: list = field(default_factory=list)
    list_editable: list = field(default_factory=list)
    search_fields: list = field(default_factory=list)
    ordering: list = field(default_factory=list)
    fieldsets: list = field(default_factory=list)  # [(titre, [champs], replié?)]
    readonly: list = field(default_factory=list)
    actions: list = field(default_factory=list)
    inlines: list = field(default_factory=list)
    quick_filters: list = field(default_factory=list)  # [{'label':..., 'params': {...}}]
    prepopulated: dict = field(default_factory=dict)  # {'slug': 'name_fr'}
    widgets: dict = field(default_factory=dict)  # {'thumbnail_url': 'image_url'}
    extra_fields: dict = field(default_factory=dict)  # champs virtuels (ex. mot de passe)
    labels: dict = field(default_factory=dict)  # libellés propres à la ressource
    help_texts: dict = field(default_factory=dict)  # aides propres à la ressource
    in_menu: bool = True
    can_add: bool = True
    can_delete: bool = True
    superuser_only: bool = False
    before_save: Optional[Callable] = None  # (instance, data, request, created)
    after_save: Optional[Callable] = None  # (instance, request, created)
    get_queryset: Optional[Callable] = None
    validate: Optional[Callable] = None  # (instance|None, data, request) -> lève ValidationError

    def __post_init__(self):
        meta = self.model._meta
        self.label = self.label or str(meta.verbose_name).capitalize()
        self.label_plural = self.label_plural or str(meta.verbose_name_plural).capitalize()
        if not self.ordering:
            self.ordering = list(meta.ordering or ['-pk'])

    # ------------------------------------------------------------------ champs
    def form_fields(self):
        names = []
        for _title, fields, *_ in self.fieldsets:
            names.extend(fields)
        return names

    def all_field_names(self):
        names = ['pk'] + list(self.list_display) + self.form_fields()
        seen, out = set(), []
        for n in names:
            if n not in seen and n not in self.extra_fields:
                seen.add(n)
                out.append(n)
        return out

    def model_field(self, name):
        try:
            return self.model._meta.get_field(name)
        except Exception:  # noqa: BLE001
            return None

    def is_readonly(self, name):
        f = self.model_field(name)
        if name in self.readonly or name == 'pk':
            return True
        if f is None:
            return name not in self.extra_fields
        return (not f.editable) or getattr(f, 'auto_now', False) or getattr(f, 'auto_now_add', False) or f.primary_key


def resource_for_model(model):
    for res in REGISTRY.values():
        if res.model is model:
            return res
    return None


def register(resource: Resource):
    REGISTRY[resource.key] = resource
    return resource


def field_type(res: Resource, name: str, f) -> str:
    if name in res.widgets:
        return res.widgets[name]
    if f is None:
        return 'text'
    if isinstance(f, (models.ForeignKey, models.OneToOneField)):
        return 'fk'
    if isinstance(f, models.ManyToManyField):
        return 'm2m'
    if getattr(f, 'choices', None):
        return 'choice'
    mapping = [
        (models.ImageField, 'image'),
        (models.FileField, 'file'),
        (models.BooleanField, 'boolean'),
        (models.DateTimeField, 'datetime'),
        (models.DateField, 'date'),
        (models.DurationField, 'duration'),
        (models.DecimalField, 'decimal'),
        (models.FloatField, 'decimal'),
        (models.IntegerField, 'integer'),
        (models.EmailField, 'email'),
        (models.URLField, 'url'),
        (models.SlugField, 'slug'),
        (models.UUIDField, 'uuid'),
        (models.JSONField, 'json'),
        (models.TextField, 'textarea'),
    ]
    for cls, t in mapping:
        if isinstance(f, cls):
            return t
    if name == 'color':
        return 'color'
    return 'text'


LANG = {'fr': 'français', 'en': 'anglais', 'ar': 'arabe'}
BASE_LABELS = {
    'title': 'Titre', 'description': 'Description', 'summary': 'Résumé', 'question': 'Question',
    'transcript': 'Transcription', 'name': 'Nom',
}
LABELS = {
    'id': 'ID', 'category': 'Catégorie', 'language': 'Langue', 'status': 'Statut', 'views_count': 'Vues',
    'downloads_count': 'Téléchargements', 'plays_count': 'Écoutes', 'is_featured': 'En vedette',
    'published_at': 'Publié le', 'created_at': 'Créé le', 'updated_at': 'Modifié le',
    'cover_image': 'Image de couverture', 'pdf_file': 'Fichier PDF', 'audio_file': 'Fichier audio',
    'file': 'Fichier', 'file_size': 'Taille (octets)', 'duration': 'Durée (hh:mm:ss)', 'is_published': 'Publié',
    'author': 'Auteur', 'tags': 'Mots-clés', 'youtube_url': 'Lien YouTube', 'youtube_id': 'Identifiant YouTube',
    'thumbnail_url': 'Miniature', 'slug': 'Identifiant dans l\'adresse (slug)', 'icon': 'Icône', 'color': 'Couleur',
    'parent': 'Catégorie parente', 'order': 'Ordre d\'affichage', 'is_active': 'Actif', 'keywords': 'Mots-clés',
    'source': 'Origine', 'submitted_by': 'Envoyée par (compte)', 'submitter_language': 'Langue du demandeur',
    'document_type': 'Type de document', 'pages_count': 'Nombre de pages', 'user': 'Utilisateur', 'role': 'Rôle',
    'email': 'Email', 'phone': 'Téléphone', 'country': 'Pays', 'preferred_language': 'Langue préférée',
    'bio': 'Biographie', 'avatar': 'Photo de profil', 'is_email_verified': 'Email vérifié',
    'email_notifications': 'Notifications par email', 'push_notifications': 'Notifications push',
    'in_app_notifications': 'Notifications dans l\'application', 'dark_mode': 'Mode sombre',
    'content_type': 'Type de contenu', 'content_id': 'Identifiant du contenu', 'is_private': 'Privée',
    'action': 'Action', 'search_query': 'Recherche', 'metadata': 'Données (JSON)', 'code': 'Code',
    'badge': 'Badge', 'awarded_at': 'Attribué le', 'price': 'Prix', 'currency': 'Devise',
    'duration_days': 'Durée (jours)', 'plan': 'Formule', 'start_date': 'Début', 'end_date': 'Fin',
    'auto_renewal': 'Renouvellement automatique', 'reference': 'Référence', 'amount': 'Montant',
    'payment_method': 'Moyen de paiement', 'paid_at': 'Payé le', 'invoice': 'Facture',
    'subscription': 'Abonnement', 'contribution_type': 'Type de contribution', 'receipt': 'Reçu',
    'added_at': 'Ajouté le', 'collection': 'Collection', 'answers': 'Réponses',
}


def label_for(res: Resource, name: str, f) -> str:
    if name in res.labels:
        return res.labels[name]
    explicit = f is not None and str(f.verbose_name) != f.name.replace('_', ' ')
    if explicit:
        return str(f.verbose_name)[:1].upper() + str(f.verbose_name)[1:]
    if name in LABELS:
        return LABELS[name]
    base, _, lang = name.rpartition('_')
    if lang in LANG and base in BASE_LABELS:
        return f'{BASE_LABELS[base]} ({LANG[lang]})'
    return name.replace('_', ' ').capitalize()


def field_meta(res: Resource, name: str) -> dict:
    if name in res.extra_fields:
        return {'name': name, **res.extra_fields[name]}
    if name == 'pk':
        return {'name': 'pk', 'label': 'ID', 'type': 'text', 'readonly': True, 'required': False}
    f = res.model_field(name)
    t = field_type(res, name, f)
    meta = {
        'name': name,
        'label': label_for(res, name, f),
        'type': t,
        'readonly': res.is_readonly(name),
        'required': bool(f is not None and not res.is_readonly(name) and t != 'boolean'
                         and not f.blank and not f.null and f.default is models.NOT_PROVIDED),
        'help_text': res.help_texts.get(name) or str(getattr(f, 'help_text', '') or ''),
    }
    if f is not None:
        meta['allow_blank'] = bool(f.blank or f.null)
        if f.default is not models.NOT_PROVIDED and not callable(f.default) and isinstance(f.default, (str, bool, int, float)):
            meta['default'] = f.default
    if f is not None and getattr(f, 'max_length', None) and t in ('text', 'slug', 'email', 'url'):
        meta['max_length'] = f.max_length
    if t == 'choice':
        meta['choices'] = [{'value': v, 'label': str(lbl)} for v, lbl in f.choices]
    if t in ('fk', 'm2m'):
        target = resource_for_model(f.related_model)
        meta['resource'] = target.key if target else None
    if name in res.prepopulated:
        meta['prepopulate_from'] = res.prepopulated[name]
    if name.endswith('_ar'):
        meta['dir'] = 'rtl'
    if name in res.list_editable:
        meta['list_editable'] = True
    return meta


def resource_meta(res: Resource) -> dict:
    names = res.all_field_names()
    for n in res.extra_fields:
        names.append(n)
    fields = {n: field_meta(res, n) for n in names}
    filters = []
    for name in res.list_filter:
        fm = field_meta(res, name)
        entry = {'name': name, 'label': fm['label'], 'type': fm['type']}
        if fm['type'] == 'choice':
            entry['choices'] = fm['choices']
        if fm['type'] == 'fk':
            entry['resource'] = fm.get('resource')
        filters.append(entry)
    return {
        'key': res.key,
        'label': res.label,
        'label_plural': res.label_plural,
        'group': res.group,
        'icon': res.icon,
        'in_menu': res.in_menu,
        'can_add': res.can_add,
        'can_delete': res.can_delete,
        'list_display': [n for n in res.list_display],
        'list_editable': res.list_editable,
        'search': bool(res.search_fields),
        'search_hint': ', '.join(str(field_meta(res, s.split('__')[0])['label']).lower() for s in res.search_fields[:4]),
        'ordering': res.ordering,
        'sortable': [n for n in res.list_display if res.model_field(n) is not None and not isinstance(res.model_field(n), models.ManyToManyField)],
        'filters': filters,
        'quick_filters': res.quick_filters,
        'fieldsets': [
            {'title': t, 'fields': fs, 'collapsed': bool(rest and rest[0])}
            for (t, fs, *rest) in res.fieldsets
        ],
        'fields': fields,
        'actions': [
            {'name': a.name, 'label': a.label, 'confirm': a.confirm, 'destructive': a.destructive, 'icon': a.icon}
            for a in res.actions
        ],
        'inlines': [{'resource': i.resource, 'fk': i.fk, 'label': i.label} for i in res.inlines],
    }
