from django.urls import path, include
from rest_framework.routers import DefaultRouter

from . import qr_views, views

router = DefaultRouter()

router.register(r"structure-items", views.FarmStructureItemViewSet, basename="farm-structure-items")
router.register(r"asset-implements", views.FarmAssetImplementViewSet, basename="farm-asset-implements")
router.register(r"assets", views.FarmAssetViewSet, basename="farm-assets")
router.register(r"structures", views.FarmStructureViewSet, basename="farm-structures")
router.register(r"sectors", views.SectorViewSet, basename="farm-sectors")
router.register(r"", views.FarmViewSet, basename="farms")

urlpatterns = [
    path("qr-labels/", qr_views.qr_labels, name="farm-qr-labels"),
    path("qr-labels/<uuid:pk>/revoke/", qr_views.qr_label_revoke, name="farm-qr-label-revoke"),
    path("qr-labels/<uuid:pk>/replace/", qr_views.qr_label_replace, name="farm-qr-label-replace"),
    path("qr-labels/<uuid:pk>/qr.svg", qr_views.qr_label_svg, name="farm-qr-label-svg"),
    path("qr/<str:token>/", qr_views.qr_resolve, name="farm-qr-resolve"),
    path("inspections/", qr_views.inspections, name="farm-inspections"),
    path("", include(router.urls)),
]
