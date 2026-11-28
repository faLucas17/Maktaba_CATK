"""Sérialiseurs générés automatiquement à partir du registre du back-office."""
from django.db import models
from rest_framework import serializers

from .registry import Resource

_CACHE: dict = {}


def _label(obj):
    return str(obj) if obj is not None else ''


def build_serializer(res: Resource):
    if res.key in _CACHE:
        return _CACHE[res.key]

    names = [n for n in res.all_field_names() if n != 'pk']
    attrs = {}
    fk_names, m2m_names = [], []
    for n in names:
        f = res.model_field(n)
        if isinstance(f, (models.ForeignKey, models.OneToOneField)):
            fk_names.append(n)
        elif isinstance(f, models.ManyToManyField):
            m2m_names.append(n)

    def get__label(self, obj):
        return _label(obj)

    attrs['_label'] = serializers.SerializerMethodField()
    attrs['get__label'] = get__label
    attrs['pk'] = serializers.SerializerMethodField()
    attrs['get_pk'] = lambda self, obj: str(obj.pk)

    for n in fk_names:
        attrs[f'{n}_label'] = serializers.SerializerMethodField()
        attrs[f'get_{n}_label'] = (lambda name: lambda self, obj: _label(getattr(obj, name, None)))(n)
    for n in m2m_names:
        attrs[f'{n}_labels'] = serializers.SerializerMethodField()
        attrs[f'get_{n}_labels'] = (
            lambda name: lambda self, obj: [{'value': str(o.pk), 'label': _label(o)} for o in getattr(obj, name).all()]
        )(n)

    read_only = [n for n in names if res.is_readonly(n)]
    extra_kwargs = {}
    for n in names:
        f = res.model_field(n)
        if f is None or n in read_only:
            continue
        kw = {}
        if isinstance(f, models.FileField):
            kw['required'] = not f.blank and not f.null
            kw['allow_null'] = True
        if getattr(f, 'blank', False) and isinstance(f, (models.CharField, models.TextField)):
            kw['allow_blank'] = True
            kw['required'] = False
        if kw:
            extra_kwargs[n] = kw

    meta = type('Meta', (), {
        'model': res.model,
        'fields': ['pk', '_label'] + names + [f'{n}_label' for n in fk_names] + [f'{n}_labels' for n in m2m_names],
        'read_only_fields': read_only,
        'extra_kwargs': extra_kwargs,
    })
    attrs['Meta'] = meta
    cls = type(f'{res.model.__name__}BackofficeSerializer', (serializers.ModelSerializer,), attrs)
    _CACHE[res.key] = cls
    return cls
