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
    # Public reads counted once per page view by the browser (the help home lists the most read).
    view_count = models.PositiveIntegerField(default=0)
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


class WikiFavorite(BaseModel):
    """Article saved by a signed-in user; listed in the user's profile in the system."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wiki_favorites")
    article = models.ForeignKey(WikiArticle, on_delete=models.CASCADE, related_name="favorites")

    class Meta:
        ordering = ("-created_at",)
        constraints = [models.UniqueConstraint(fields=("user", "article"), name="wiki_favorite_unique")]


class WikiRating(BaseModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wiki_ratings")
    article = models.ForeignKey(WikiArticle, on_delete=models.CASCADE, related_name="ratings")
    score = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("user", "article"), name="wiki_rating_unique"),
            models.CheckConstraint(condition=models.Q(score__gte=1, score__lte=5), name="wiki_rating_score_range"),
        ]


class WikiReaction(BaseModel):
    class Emoji(models.TextChoices):
        LIKE = "like", "👍"
        LOVE = "love", "❤️"
        CELEBRATE = "celebrate", "🎉"
        INSIGHT = "insight", "💡"
        CONFUSED = "confused", "🤔"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wiki_reactions")
    article = models.ForeignKey(WikiArticle, on_delete=models.CASCADE, related_name="reactions")
    emoji = models.CharField(max_length=12, choices=Emoji.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("user", "article", "emoji"), name="wiki_reaction_unique")]


class WikiComment(BaseModel):
    class Status(models.TextChoices):
        VISIBLE = "visible", "Visível"
        HIDDEN = "hidden", "Oculto pela moderação"

    article = models.ForeignKey(WikiArticle, on_delete=models.CASCADE, related_name="comments")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wiki_comments")
    body = models.TextField(max_length=1000)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.VISIBLE, db_index=True)
    moderated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    moderated_at = models.DateTimeField(null=True, blank=True)
    moderation_reason = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ("-created_at",)


def improvement_path(instance, filename):
    return f"improvements/{uuid.uuid4().hex}"


class ImprovementRequest(BaseModel):
    """Improvement suggestion sent from the documentation footer; tracked as a protocol."""

    class Status(models.TextChoices):
        ANALYSIS = "analysis", "Em análise"
        DEVELOPMENT = "development", "Em desenvolvimento"
        DONE = "done", "Feito"
        DECLINED = "declined", "Não aprovado"

    protocol = models.CharField(max_length=20, unique=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="improvement_requests")
    organization = models.ForeignKey("organizations.Organization", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    title = models.CharField(max_length=160)
    description = models.TextField(max_length=4000)
    links = models.JSONField(default=list, blank=True)
    page = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ANALYSIS, db_index=True)
    status_note = models.CharField(max_length=500, blank=True)
    status_changed_at = models.DateTimeField(null=True, blank=True)
    history = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ("-created_at",)


class ImprovementAttachment(BaseModel):
    request = models.ForeignKey(ImprovementRequest, on_delete=models.CASCADE, related_name="attachments")
    file = models.FileField(upload_to=improvement_path, storage=SupportAttachmentStorage())
    content_type = models.CharField(max_length=40)
