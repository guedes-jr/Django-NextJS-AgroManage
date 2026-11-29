import uuid

from django.db import transaction
from django.db.models import Count, F, Max, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.platform_admin.services import record_platform_action
from common.permissions import IsPlatformAdmin
from .models import WikiArticle, WikiBook, WikiChapter, WikiRevision
from .search import normalize_search_text, revision_search_text
from .serializers import ArticleSerializer, BookSerializer, ChapterSerializer, RevisionDetailSerializer, RevisionSerializer, VersionSerializer, document_asset_ids


class WikiConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "O artigo foi alterado. Atualize antes de salvar."
    default_code = "wiki_version_conflict"


class BookViewSet(viewsets.ModelViewSet):
    queryset = WikiBook.objects.all()
    serializer_class = BookSerializer
    permission_classes = [IsPlatformAdmin]
    http_method_names = ("get", "post", "patch", "head", "options")

    def perform_create(self, serializer):
        book = serializer.save()
        record_platform_action(request=self.request, action="wiki.book.created", object_type="WikiBook", object_id=book.id)

    def perform_update(self, serializer):
        book = serializer.save()
        record_platform_action(request=self.request, action="wiki.book.updated", object_type="WikiBook", object_id=book.id)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        book = get_object_or_404(self.get_queryset().select_for_update(), pk=kwargs["pk"])
        serializer = self.get_serializer(book, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        expected = serializer.validated_data.pop("expected_updated_at", None)
        if expected is not None and expected != book.updated_at:
            raise WikiConflict("O livro foi alterado. Atualize antes de salvar.")
        self.perform_update(serializer)
        return Response(self.get_serializer(book).data)


class ChapterViewSet(viewsets.ModelViewSet):
    queryset = WikiChapter.objects.select_related("book")
    serializer_class = ChapterSerializer
    permission_classes = [IsPlatformAdmin]
    http_method_names = ("get", "post", "patch", "head", "options")

    def get_queryset(self):
        queryset = super().get_queryset()
        book = self.request.query_params.get("book", "").strip()
        if self.action == "list" and book:
            try:
                queryset = queryset.filter(book_id=uuid.UUID(book))
            except (ValueError, TypeError, AttributeError):
                raise ValidationError({"book": "Livro inválido."})
        return queryset

    def perform_create(self, serializer):
        chapter = serializer.save()
        record_platform_action(request=self.request, action="wiki.chapter.created", object_type="WikiChapter", object_id=chapter.id)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        chapter = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=kwargs["pk"])
        serializer = self.get_serializer(chapter, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        expected = serializer.validated_data.pop("expected_updated_at")
        if expected != chapter.updated_at:
            raise WikiConflict("O capítulo foi alterado. Atualize antes de salvar.")
        chapter = serializer.save()
        record_platform_action(request=request, action="wiki.chapter.updated", object_type="WikiChapter", object_id=chapter.id)
        return Response(self.get_serializer(chapter).data)


class ArticleViewSet(viewsets.ModelViewSet):
    queryset = WikiArticle.objects.select_related("book", "chapter", "published_revision")
    serializer_class = ArticleSerializer
    permission_classes = [IsPlatformAdmin]
    http_method_names = ("get", "post", "patch", "head", "options")
    search_fields = ("title", "summary", "slug")

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action != "list":
            return queryset
        archive = self.request.query_params.get("archive", "active").strip() or "active"
        if archive not in {"active", "archived", "all"}:
            raise ValidationError({"archive": "Situação de arquivo inválida."})
        if archive != "all":
            queryset = queryset.filter(archived_at__isnull=archive == "active")
        book = self.request.query_params.get("book", "").strip()
        if book:
            try:
                book_id = uuid.UUID(book)
            except (ValueError, TypeError, AttributeError):
                raise ValidationError({"book": "Livro inválido."})
            queryset = queryset.filter(book_id=book_id)
        publication = self.request.query_params.get("publication", "").strip()
        if publication:
            if publication not in {"published", "unpublished"}:
                raise ValidationError({"publication": "Situação inválida."})
            if publication == "published":
                queryset = queryset.filter(archived_at__isnull=True, published_revision__isnull=False)
            else:
                queryset = queryset.filter(Q(archived_at__isnull=False) | Q(published_revision__isnull=True))
        return queryset

    def perform_create(self, serializer):
        article = serializer.save(updated_by=self.request.user)
        record_platform_action(request=self.request, action="wiki.article.created", object_type="WikiArticle", object_id=article.id)

    @staticmethod
    def ensure_active(article):
        if article.archived_at:
            raise ValidationError({"detail": "Recupere o artigo antes de alterá-lo ou publicá-lo."})

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        article = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=kwargs["pk"])
        self.ensure_active(article)
        serializer = self.get_serializer(article, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        expected = serializer.validated_data.pop("expected_version")
        if expected != article.version:
            raise WikiConflict()
        article = serializer.save(version=article.version + 1, updated_by=request.user)
        record_platform_action(request=request, action="wiki.article.updated", object_type="WikiArticle", object_id=article.id)
        return Response(self.get_serializer(article).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def publish(self, request, pk=None):
        version = VersionSerializer(data=request.data)
        version.is_valid(raise_exception=True)
        article = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=pk)
        if article.version != version.validated_data["expected_version"]:
            raise WikiConflict()
        self.ensure_active(article)
        ArticleSerializer(instance=article, data={"body": article.body, "expected_version": article.version}, partial=True).is_valid(raise_exception=True)
        chapter_name = article.chapter.name if article.chapter else ""
        revision = WikiRevision.objects.create(article=article, title=article.title, summary=article.summary, body=article.body, book_name=article.book.name, book_identity=article.book_id, book_slug=article.book.slug, chapter_name=chapter_name, chapter_position=article.chapter.position if article.chapter else None, article_position=article.position, search_text=revision_search_text(article.title, article.summary, article.book.name, article.body, chapter_name), published_by=request.user)
        revision.assets.set(document_asset_ids(article.body))
        article.published_revision = revision
        article.version += 1
        article.save(update_fields=("published_revision", "version", "updated_at"))
        record_platform_action(request=request, action="wiki.article.published", object_type="WikiArticle", object_id=article.id)
        return Response(self.get_serializer(article).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def unpublish(self, request, pk=None):
        version = VersionSerializer(data=request.data)
        version.is_valid(raise_exception=True)
        article = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=pk)
        if article.version != version.validated_data["expected_version"]:
            raise WikiConflict()
        self.ensure_active(article)
        article.published_revision = None
        article.version += 1
        article.save(update_fields=("published_revision", "version", "updated_at"))
        record_platform_action(request=request, action="wiki.article.unpublished", object_type="WikiArticle", object_id=article.id)
        return Response(self.get_serializer(article).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def archive(self, request, pk=None):
        version = VersionSerializer(data=request.data)
        version.is_valid(raise_exception=True)
        article = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=pk)
        if article.version != version.validated_data["expected_version"]:
            raise WikiConflict()
        self.ensure_active(article)
        article.archived_at = timezone.now()
        article.published_revision = None
        article.version += 1
        article.updated_by = request.user
        article.save(update_fields=("archived_at", "published_revision", "version", "updated_by", "updated_at"))
        record_platform_action(request=request, action="wiki.article.archived", object_type="WikiArticle", object_id=article.id)
        return Response(self.get_serializer(article).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def unarchive(self, request, pk=None):
        version = VersionSerializer(data=request.data)
        version.is_valid(raise_exception=True)
        article = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=pk)
        if article.version != version.validated_data["expected_version"]:
            raise WikiConflict()
        if not article.archived_at:
            raise ValidationError({"detail": "O artigo não está arquivado."})
        article.archived_at = None
        article.published_revision = None
        article.version += 1
        article.updated_by = request.user
        article.save(update_fields=("archived_at", "published_revision", "version", "updated_by", "updated_at"))
        record_platform_action(request=request, action="wiki.article.unarchived", object_type="WikiArticle", object_id=article.id)
        return Response(self.get_serializer(article).data)

    @action(detail=True, methods=["get"])
    def revisions(self, request, pk=None):
        article = self.get_object()
        revisions = article.revisions.select_related("published_by").order_by("-created_at", "-id")
        page = self.paginate_queryset(revisions)
        serializer = RevisionSerializer(page if page is not None else revisions, many=True, context={"article": article})
        return self.get_paginated_response(serializer.data) if page is not None else Response(serializer.data)

    @action(detail=True, methods=["get"], url_path=r"revisions/(?P<revision_id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})")
    def revision_detail(self, request, pk=None, revision_id=None):
        article = self.get_object()
        revision = get_object_or_404(WikiRevision.objects.select_related("published_by"), pk=revision_id, article=article)
        response = Response(RevisionDetailSerializer(revision, context={"article": article}).data)
        response["Cache-Control"] = "private, no-store"
        return response

    @action(detail=True, methods=["post"], url_path=r"revisions/(?P<revision_id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/restore")
    @transaction.atomic
    def restore_revision(self, request, pk=None, revision_id=None):
        version = VersionSerializer(data=request.data)
        version.is_valid(raise_exception=True)
        article = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=pk)
        if article.version != version.validated_data["expected_version"]:
            raise WikiConflict()
        self.ensure_active(article)
        revision = get_object_or_404(WikiRevision, pk=revision_id, article=article)
        serializer = self.get_serializer(article, data={"title": revision.title, "summary": revision.summary, "body": revision.body, "expected_version": article.version}, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.validated_data.pop("expected_version")
        article = serializer.save(version=article.version + 1, updated_by=request.user)
        record_platform_action(request=request, action="wiki.article.revision_restored", object_type="WikiArticle", object_id=article.id, extra_data={"revision_id": str(revision.id)})
        return Response(self.get_serializer(article).data)


class PublicArticleViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [AllowAny]
    authentication_classes = []
    lookup_field = "slug"
    filter_backends = []
    http_method_names = ("get", "post", "head", "options")
    queryset = WikiArticle.objects.filter(published_revision__isnull=False, archived_at__isnull=True).select_related("published_revision")

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def get_queryset(self):
        queryset = super().get_queryset()
        query = normalize_search_text(self.request.query_params.get("search", "").strip()[:200])
        if query:
            queryset = queryset.filter(published_revision__search_text__contains=query)
        book = self.request.query_params.get("book", "").strip()[:160]
        if book:
            queryset = queryset.filter(published_revision__book_name=book)
        identity = self.request.query_params.get("book_id", "").strip()
        if identity:
            try:
                queryset = queryset.filter(published_revision__book_identity=uuid.UUID(identity))
            except (ValueError, TypeError, AttributeError):
                raise ValidationError({"book_id": "Livro inválido."})
        if book and self.request.query_params.get("legacy") == "1" and not identity:
            queryset = queryset.filter(published_revision__book_identity__isnull=True)
        if book or identity:
            return queryset.order_by(F("published_revision__chapter_position").asc(nulls_last=True), "published_revision__chapter_name", "published_revision__article_position", "slug", "id")
        return queryset.order_by("slug", "id")

    @action(detail=True, methods=["post"])
    def view(self, request, slug=None):
        """Counts one public read (called once by the article page in the browser)."""
        updated = WikiArticle.objects.filter(slug=slug, published_revision__isnull=False, archived_at__isnull=True).update(view_count=F("view_count") + 1)
        return Response(status=204 if updated else 404)

    @action(detail=False, methods=["get"])
    def popular(self, request):
        """Most read articles; while nobody has read yet, the latest published ones."""
        base = WikiArticle.objects.filter(published_revision__isnull=False, archived_at__isnull=True).select_related("published_revision")
        rows = list(base.filter(view_count__gt=0).order_by("-view_count", "slug")[:6]) or list(base.order_by("-published_revision__created_at")[:6])
        return Response([{"slug": item.slug, "title": item.published_revision.title, "summary": item.published_revision.summary,
                          "book_name": item.published_revision.book_name, "chapter_name": item.published_revision.chapter_name, "views": item.view_count} for item in rows])

    @action(detail=False, methods=["get"])
    def navigation(self, request):
        """Side menu: published articles grouped by book and chapter, in the editorial order."""
        rows = (WikiArticle.objects.filter(published_revision__isnull=False, archived_at__isnull=True).select_related("published_revision")
                .order_by("published_revision__book_name", F("published_revision__chapter_position").asc(nulls_last=True), "published_revision__chapter_name",
                          "published_revision__article_position", "published_revision__title"))
        books = {}
        for item in rows[:1000]:
            revision = item.published_revision
            book = books.setdefault(revision.book_name, {"name": revision.book_name, "book_id": str(revision.book_identity) if revision.book_identity else None, "chapters": {}})
            chapter = book["chapters"].setdefault(revision.chapter_name, {"name": revision.chapter_name, "articles": []})
            chapter["articles"].append({"slug": item.slug, "title": revision.title})
        return Response([{**book, "chapters": list(book["chapters"].values())} for book in books.values()])

    @action(detail=True, methods=["get"])
    def related(self, request, slug=None):
        article = self.get_object()
        identity = article.published_revision.book_identity
        same_book = {"published_revision__book_identity": identity} if identity else {"published_revision__book_identity__isnull": True, "published_revision__book_name": article.published_revision.book_name}
        related = (WikiArticle.objects.filter(published_revision__isnull=False, archived_at__isnull=True, **same_book)
                   .exclude(pk=article.pk).select_related("published_revision")
                   .order_by("published_revision__title", "slug", "id")[:4])
        return Response([{"slug": item.slug, "title": item.published_revision.title, "summary": item.published_revision.summary} for item in related])

    def get_serializer_class(self):
        from rest_framework import serializers

        class PublicSerializer(serializers.ModelSerializer):
            title = serializers.CharField(source="published_revision.title")
            summary = serializers.CharField(source="published_revision.summary")
            body = serializers.JSONField(source="published_revision.body")
            book_name = serializers.CharField(source="published_revision.book_name")
            book_id = serializers.UUIDField(source="published_revision.book_identity", allow_null=True)
            book_slug = serializers.CharField(source="published_revision.book_slug", allow_blank=True)
            chapter_name = serializers.CharField(source="published_revision.chapter_name")
            published_at = serializers.DateTimeField(source="published_revision.created_at")

            class Meta:
                model = WikiArticle
                fields = ("slug", "title", "summary", "body", "book_name", "book_id", "book_slug", "chapter_name", "published_at")

        return PublicSerializer


class PublicBookSerializer(serializers.Serializer):
    name = serializers.CharField()
    book_id = serializers.UUIDField(source="published_book_id", allow_null=True)
    book_slug = serializers.CharField(allow_blank=True)
    article_count = serializers.IntegerField()


class PublicSitemapSerializer(serializers.ModelSerializer):
    published_at = serializers.DateTimeField(source="published_revision.created_at")

    class Meta:
        model = WikiArticle
        fields = ("slug", "published_at")


class PublicSitemapViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    permission_classes = [AllowAny]
    authentication_classes = []
    filter_backends = []
    serializer_class = PublicSitemapSerializer
    http_method_names = ("get", "head", "options")
    queryset = WikiArticle.objects.filter(published_revision__isnull=False, archived_at__isnull=True).select_related("published_revision").only("slug", "published_revision__created_at").order_by("slug", "id")

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class PublicBookViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Group only published snapshot names, never draft book metadata."""
    permission_classes = [AllowAny]
    authentication_classes = []
    filter_backends = []
    serializer_class = PublicBookSerializer
    http_method_names = ("get", "head", "options")

    def get_queryset(self):
        return (WikiArticle.objects.filter(published_revision__isnull=False, archived_at__isnull=True)
                .values(name=F("published_revision__book_name"), published_book_id=F("published_revision__book_identity"))
                .annotate(article_count=Count("id"), book_slug=Max("published_revision__book_slug"))
                .order_by("name", "published_book_id"))


class PublicFaqViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Frequently asked questions published in /platform → Central de suporte (kind FAQ)."""
    permission_classes = [AllowAny]
    authentication_classes = []
    filter_backends = []
    pagination_class = None
    http_method_names = ("get", "head", "options")

    def get_queryset(self):
        from apps.ai_assistant.models import SupportArticle

        return SupportArticle.objects.filter(kind=SupportArticle.Kind.FAQ, is_published=True).order_by("position", "title")[:12]

    def list(self, request, *args, **kwargs):
        return Response([{"id": str(row.pk), "question": row.title, "answer": row.content, "category": row.category} for row in self.get_queryset()])
