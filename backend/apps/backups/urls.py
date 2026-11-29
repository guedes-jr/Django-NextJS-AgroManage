from django.urls import path

from . import views

urlpatterns = [
    path("", views.organization_backup, name="organization-backup"),
    path("run/", views.organization_backup_run, name="organization-backup-run"),
]
