from django.urls import path

from . import views

urlpatterns = [
    path("", views.platform_backups, name="platform-backups"),
    path("<uuid:organization_id>/", views.platform_backup_retention, name="platform-backup-retention"),
]
