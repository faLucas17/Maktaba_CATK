from django.urls import path

from .views import DashboardView, LogView, MetaView, ResourceViewSet

collection = ResourceViewSet.as_view({'get': 'list', 'post': 'create'})
bulk = ResourceViewSet.as_view({'post': 'bulk'})
choices = ResourceViewSet.as_view({'get': 'choices'})
detail = ResourceViewSet.as_view({'get': 'retrieve', 'put': 'update', 'patch': 'partial_update', 'delete': 'destroy'})

urlpatterns = [
    path('meta/', MetaView.as_view(), name='backoffice_meta'),
    path('dashboard/', DashboardView.as_view(), name='backoffice_dashboard'),
    path('logs/', LogView.as_view(), name='backoffice_logs'),
    path('<str:resource>/', collection, name='backoffice_list'),
    path('<str:resource>/bulk/', bulk, name='backoffice_bulk'),
    path('<str:resource>/choices/', choices, name='backoffice_choices'),
    path('<str:resource>/<str:pk>/', detail, name='backoffice_detail'),
]
