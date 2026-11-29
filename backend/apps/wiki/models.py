from django.conf import settings
from django.db import models

from common.models import BaseModel
from apps.ai_assistant.ticket_storage import SupportAttachmentStorage
import uuid


def wiki_asset_path(instance, filename):
    return f"wiki-private/{uuid.uuid4().hex}"


class WikiAsset(BaseModel):
    file = models.FileField(upload_to=wiki_asset_path, storage=SupportAttachmentStorage())
    content_type = models.CharField(max_length=40)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="wiki_uploads")


class WikiBook(BaseModel):
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, unique=True)
    description = models.TextField(blank=True)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ("position", "name", "id")


class WikiChapter(BaseModel):
    book = models.ForeignKey(WikiBook, on_delete=models.PROTECT, related_name="chapters")
    name = models.CharField(max_length=160)
    description = models.TextField(blank=True)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ("position", "name", "id")
        constraints = [models.UniqueConstraint(fields=("book", "name"), name="wiki_chapter_book_name_unique")]


class WikiArticle(BaseModel):
    book = models.ForeignKey(WikiBook, on_delete=models.PROTECT, related_name="articles")
    chapter = models.ForeignKey(WikiChapter, null=True, blank=True, on_delete=models.PROTECT, related_name="articles")
    slug = models.SlugField(max_length=180, unique=True)
    title = models.CharField(max_length=200)
    summary = models.CharField(max_length=500, blank=True)
    body = models.JSONField(default=dict)
    position = models.PositiveIntegerField(default=0)
    version = models.PositiveIntegerField(default=1)
    archived_at = models.DateTimeField(null=True, blank=True)
    published_revision = models.ForeignKey("WikiRevision", null=True, blank=True, on_delete=models.PROTECT, related_name="published_for")
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="wiki_edits")

    class Meta:
        ordering = ("position", "title", "id")


class WikiRevision(BaseModel):
    article = models.ForeignKey(WikiArticle, on_delete=models.PROTECT, related_name="revisions")
    title = models.CharField(max_length=200)
    summary = models.CharField(max_length=500, blank=True)
    body = models.JSONField()
    book_name = models.CharField(max_length=160)
    book_identity = models.UUIDField(null=True, blank=True)
    book_slug = models.CharField(max_length=180, blank=True, default="")
    chapter_name = models.CharField(max_length=160, blank=True, default="")
    chapter_position = models.PositiveIntegerField(null=True, blank=True)
    article_position = models.PositiveIntegerField(default=0)
    search_text = models.TextField(blank=True, default="", editable=False)
    published_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="wiki_publications")
    assets = models.ManyToManyField(WikiAsset, related_name="revisions", blank=True)

    class Meta:
        ordering = ("-created_at", "-id")
