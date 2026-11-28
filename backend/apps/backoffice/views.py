"""
API de l'espace Administration intégré à l'application.

Toutes les routes sont sous /api/v1/backoffice/ et réservées aux comptes
administrateurs (rôle admin / superadmin, ou compte staff / superuser Django).
"""
from datetime import timedelta
from functools import reduce
import operator

from django.contrib.admin.models import ADDITION, CHANGE, DELETION, LogEntry
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import models, transaction
from django.db.models import ProtectedError, Q
from django.http import Http404
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from . import resources  # noqa: F401  (enregistre les ressources)
from .registry import REGISTRY, resource_meta
from .serializers import build_serializer


def can_access_backoffice(user) -> bool:
    return bool(
        user and user.is_authenticated and user.is_active and (
            user.is_superuser or user.is_staff or getattr(user, 'role', '') in ('admin', 'superadmin')
        )
    )


def is_super(user) -> bool:
    return bool(user.is_superuser or getattr(user, 'role', '') == 'superadmin')


class IsBackofficeUser(BasePermission):
    message = "Accès réservé aux administrateurs."

    def has_permission(self, request, view):
        return can_access_backoffice(request.user)


def log(request, obj, flag, message=''):
    try:
        LogEntry.objects.create(
            user_id=request.user.pk,
            content_type=ContentType.objects.get_for_model(obj.__class__),
            object_id=str(obj.pk),
            object_repr=str(obj)[:200],
            action_flag=flag,
            change_message=message or '',
        )
    except Exception:  # noqa: BLE001  (le journal ne doit jamais bloquer une action)
        pass


# ---------------------------------------------------------------------------- données
def normalize(res, request):
    """
    Convertit les données reçues (JSON ou formulaire multipart) en dict propre :
    listes pour les ManyToMany, None pour les valeurs vides non textuelles,
    fichiers pris dans request.FILES, « <champ>__clear » pour supprimer un fichier.
    """
    raw = request.data
    is_multipart = hasattr(raw, 'getlist')
    data = {}
    clear = set()
    keys = set(raw.keys())
    for key in keys:
        if key.endswith('__clear'):
            if str(raw.get(key)).lower() in ('1', 'true', 'on'):
                clear.add(key[:-7])
            continue
        if key in ('pk', '_label') or key.endswith('_label') or key.endswith('_labels'):
            continue
        f = res.model_field(key)
        if key in res.extra_fields:
            data[key] = raw.get(key)
            continue
        if f is None or res.is_readonly(key):
            continue
        if isinstance(f, models.ManyToManyField):
            values = raw.getlist(key) if is_multipart else (raw.get(key) or [])
            if isinstance(values, str):
                values = [values]
            data[key] = [v for v in values if v not in ('', None)]
            continue
        value = raw.get(key)
        if isinstance(f, models.FileField):
            if value in ('', None, 'null'):
                continue  # pas de nouveau fichier : on garde l'existant
            data[key] = value
            continue
        if isinstance(f, models.BooleanField):
            data[key] = str(value).lower() in ('1', 'true', 'on', 'yes') if isinstance(value, str) else bool(value)
            continue
        if isinstance(f, models.JSONField) and isinstance(value, str):
            import json
            try:
                data[key] = json.loads(value) if value.strip() else {}
            except ValueError as exc:
                raise ValidationError({key: ['JSON invalide.']}) from exc
            continue
        if value in ('', 'null', None):
            is_text = isinstance(f, (models.CharField, models.TextField))
            value = '' if is_text and not f.null else None
        data[key] = value
    for name in clear:
        f = res.model_field(name)
        if isinstance(f, models.FileField) and name not in data:
            data[name] = None
    return data


# ---------------------------------------------------------------------------- ressources
class ResourceViewSet(viewsets.ModelViewSet):
    permission_classes = [IsBackofficeUser]
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    throttle_scope = None
    lookup_value_regex = '[^/]+'

    # -- ressource courante
    @property
    def res(self):
        key = self.kwargs.get('resource')
        res = REGISTRY.get(key)
        if res is None:
            raise Http404('Ressource inconnue.')
        if res.superuser_only and not is_super(self.request.user):
            raise PermissionDenied('Réservé au super administrateur.')
        return res

    @property
    def search_fields(self):
        return self.res.search_fields

    @property
    def filterset_fields(self):
        names = list(self.res.list_filter)
        for other in REGISTRY.values():
            for inline in other.inlines:
                if inline.resource == self.res.key and inline.fk not in names:
                    names.append(inline.fk)
        return names

    @property
    def ordering_fields(self):
        return [n for n in self.res.list_display if self.res.model_field(n) is not None] + ['created_at', 'pk']

    @property
    def ordering(self):
        return self.res.ordering

    def get_queryset(self):
        res = self.res
        qs = res.get_queryset(self.request) if res.get_queryset else res.model._default_manager.all()
        rel = [n for n in res.all_field_names() if isinstance(res.model_field(n), (models.ForeignKey, models.OneToOneField))]
        if rel:
            qs = qs.select_related(*rel)
        m2m = [n for n in res.all_field_names() if isinstance(res.model_field(n), models.ManyToManyField)]
        if m2m:
            qs = qs.prefetch_related(*m2m)
        return qs

    def get_serializer_class(self):
        return build_serializer(self.res)

    # -- écriture
    def _save(self, instance, request):
        res = self.res
        created = instance is None
        if created and not res.can_add:
            raise PermissionDenied("L'ajout n'est pas autorisé ici.")
        data = normalize(res, request)
        extra = {k: data.pop(k) for k in list(data) if k in res.extra_fields}
        if res.validate:
            res.validate(instance, {**data, **extra}, request)
        def snapshot(obj):
            if obj is None:
                return {}
            out = {}
            for k in data:
                f = res.model_field(k)
                if isinstance(f, models.ManyToManyField):
                    out[k] = sorted(str(p) for p in getattr(obj, k).values_list('pk', flat=True))
                elif isinstance(f, (models.ForeignKey, models.OneToOneField)):
                    out[k] = str(getattr(obj, f.attname) or '')
                elif isinstance(f, models.FileField):
                    out[k] = str(getattr(obj, k) or '')
                else:
                    out[k] = getattr(obj, k, None)
            return out

        before = snapshot(instance)
        ser = self.get_serializer(instance, data=data, partial=not created)
        ser.is_valid(raise_exception=True)
        with transaction.atomic():
            obj = ser.save() if created else ser.save()
            if res.before_save:
                changed = res.before_save(obj, {**data, **extra}, request, created)
                if changed:
                    obj.save()
            if res.after_save:
                res.after_save(obj, request, created)
        after = snapshot(obj)
        changed = [k for k in data if before.get(k) != after.get(k)]
        if extra.get('password'):
            changed.append('password')
        from .registry import field_meta
        labels = ', '.join(str(field_meta(res, k)['label']).lower() for k in changed)
        log(request, obj, ADDITION if created else CHANGE,
            'Ajouté depuis l\'application' if created else f'Modifié : {labels}' if labels else 'Enregistré sans changement')
        obj.refresh_from_db()
        return Response(self.get_serializer(obj).data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    def create(self, request, *args, **kwargs):
        return self._save(None, request)

    def update(self, request, *args, **kwargs):
        return self._save(self.get_object(), request)

    def partial_update(self, request, *args, **kwargs):
        return self._save(self.get_object(), request)

    def destroy(self, request, *args, **kwargs):
        res = self.res
        if not res.can_delete:
            raise PermissionDenied("La suppression n'est pas autorisée ici.")
        obj = self.get_object()
        if res.validate:
            res.validate(obj, {'__delete__': True}, request)
        label = str(obj)
        try:
            log(request, obj, DELETION, 'Supprimé depuis l\'application')
            obj.delete()
        except ProtectedError:
            raise ValidationError({'detail': f'« {label} » est encore utilisé ailleurs : impossible de le supprimer.'})
        return Response(status=status.HTTP_204_NO_CONTENT)

    # -- actions groupées (publier, dépublier, supprimer, ...)
    @action(detail=False, methods=['post'])
    def bulk(self, request, resource=None):
        res = self.res
        name = request.data.get('action')
        ids = request.data.get('ids') or []
        if not isinstance(ids, list) or not ids:
            raise ValidationError({'detail': 'Sélectionnez au moins un élément.'})
        if len(ids) > 500:
            raise ValidationError({'detail': '500 éléments maximum par action.'})
        qs = self.get_queryset().filter(pk__in=ids)
        if name == 'delete':
            if not res.can_delete:
                raise PermissionDenied("La suppression n'est pas autorisée ici.")
            if res.validate:
                for obj in qs:
                    res.validate(obj, {'__delete__': True}, request)
            count = 0
            try:
                with transaction.atomic():
                    for obj in qs:
                        log(request, obj, DELETION, 'Supprimé (action groupée)')
                        obj.delete()
                        count += 1
            except ProtectedError:
                raise ValidationError({'detail': 'Certains éléments sont encore utilisés ailleurs : rien n\'a été supprimé.'})
            return Response({'count': count, 'message': f'{count} élément(s) supprimé(s).'})
        act = next((a for a in res.actions if a.name == name), None)
        if act is None:
            raise ValidationError({'detail': 'Action inconnue.'})
        objs = list(qs)
        count = act.handler(qs, request) or 0
        for obj in objs:
            log(request, obj, CHANGE, f'Action : {act.label}')
        return Response({'count': count, 'message': f'{act.label} : {count} élément(s).'})

    # -- liste courte pour les champs de sélection (catégorie, auteur, ...)
    @action(detail=False, methods=['get'])
    def choices(self, request, resource=None):
        res = self.res
        qs = self.get_queryset()
        ids = [i for i in (request.query_params.get('ids') or '').split(',') if i]
        if ids:
            qs = qs.filter(pk__in=ids)
        else:
            term = (request.query_params.get('search') or '').strip()
            if term and res.search_fields:
                qs = qs.filter(reduce(operator.or_, [Q(**{f'{f}__icontains': term}) for f in res.search_fields]))
        try:
            limit = min(int(request.query_params.get('limit', 30)), 100)
        except ValueError:
            limit = 30
        return Response([{'value': str(o.pk), 'label': str(o)} for o in qs[:limit]])


# ---------------------------------------------------------------------------- méta, tableau de bord, journal
class MetaView(APIView):
    permission_classes = [IsBackofficeUser]

    def get(self, request):
        sup = is_super(request.user)
        items = [resource_meta(r) for r in REGISTRY.values() if sup or not r.superuser_only]
        groups = []
        for r in items:
            if r['group'] not in groups:
                groups.append(r['group'])
        return Response({
            'groups': groups,
            'resources': items,
            'user': {'email': request.user.email, 'is_super': sup},
        })


class DashboardView(APIView):
    permission_classes = [IsBackofficeUser]

    def get(self, request):
        from apps.analytics.models import ContentView, Download
        from apps.audios.models import Audio
        from apps.questions.models import Question
        from apps.teachings.models import Teaching
        from apps.users.models import User
        from apps.videos.models import Video

        now = timezone.now()
        week = now - timedelta(days=7)
        pending = Question.objects.filter(source=Question.SOURCE_PUBLIC, status=Question.STATUS_PENDING)
        today = now.date()

        def safe_count(qs):
            try:
                return qs.count()
            except Exception:  # noqa: BLE001
                return 0

        return Response({
            'cards': [
                {'key': 'teachings', 'label': 'Enseignements', 'total': Teaching.objects.count(),
                 'detail': f"{Teaching.objects.filter(status='published').count()} publiés, {Teaching.objects.filter(status='draft').count()} brouillons"},
                {'key': 'audios', 'label': 'Audios', 'total': Audio.objects.count(),
                 'detail': f"{Audio.objects.filter(is_published=True).count()} publiés"},
                {'key': 'videos', 'label': 'Émissions', 'total': Video.objects.count(),
                 'detail': f"{Video.objects.filter(is_published=True).count()} publiées"},
                {'key': 'questions', 'label': 'Questions', 'total': Question.objects.count(),
                 'detail': f"{pending.count()} en attente de réponse"},
                {'key': 'users', 'label': 'Utilisateurs', 'total': User.objects.count(),
                 'detail': f"{User.objects.filter(created_at__gte=week).count()} nouveaux cette semaine"},
            ],
            'traffic': {
                'views_today': safe_count(ContentView.objects.filter(created_at__date=today)),
                'downloads_today': safe_count(Download.objects.filter(created_at__date=today)),
                'views_total': safe_count(ContentView.objects.all()),
                'downloads_total': safe_count(Download.objects.all()),
            },
            'pending_questions': [
                {'pk': str(q.pk), 'title': q.title_fr, 'name': q.submitter_name, 'created_at': q.created_at}
                for q in pending.order_by('-created_at')[:6]
            ],
            'pending_count': pending.count(),
            'top_teachings': [
                {'pk': str(t.pk), 'title': t.title_fr, 'views': t.views_count, 'downloads': t.downloads_count}
                for t in Teaching.objects.order_by('-views_count')[:5]
            ],
            'recent': LogSerializerMixin.serialize(LogEntry.objects.select_related('user', 'content_type')[:8]),
        })


class LogSerializerMixin:
    FLAGS = {ADDITION: 'ajout', CHANGE: 'modification', DELETION: 'suppression'}

    @classmethod
    def resource_key(cls, entry):
        if not entry.content_type_id:
            return None
        model = entry.content_type.model_class()
        for key, res in REGISTRY.items():
            if res.model is model:
                return key
        return None

    @classmethod
    def serialize(cls, entries):
        out = []
        for e in entries:
            out.append({
                'id': e.pk,
                'time': e.action_time,
                'user': getattr(e.user, 'email', ''),
                'action': cls.FLAGS.get(e.action_flag, ''),
                'object': e.object_repr,
                'object_id': e.object_id,
                'type': str(e.content_type.model_class()._meta.verbose_name).capitalize() if e.content_type_id and e.content_type.model_class() else '',
                'resource': cls.resource_key(e),
                'message': e.get_change_message() if e.change_message.startswith('[') else e.change_message,
            })
        return out


class LogView(APIView):
    permission_classes = [IsBackofficeUser]

    def get(self, request):
        qs = LogEntry.objects.select_related('user', 'content_type').order_by('-action_time')
        term = (request.query_params.get('search') or '').strip()
        if term:
            qs = qs.filter(Q(object_repr__icontains=term) | Q(user__email__icontains=term) | Q(change_message__icontains=term))
        try:
            page = max(int(request.query_params.get('page', 1)), 1)
        except ValueError:
            page = 1
        size = 30
        total = qs.count()
        items = LogSerializerMixin.serialize(qs[(page - 1) * size: page * size])
        return Response({'count': total, 'total_pages': max(1, -(-total // size)), 'current_page': page, 'results': items})
