import json
import re
import uuid
from urllib.parse import urlsplit

from rest_framework import serializers

from .models import WikiArticle, WikiBook, WikiChapter, WikiAsset, WikiRevision


class BookSerializer(serializers.ModelSerializer):
    expected_updated_at = serializers.DateTimeField(required=False, write_only=True)

    class Meta:
        model = WikiBook
        fields = ("id", "name", "slug", "description", "position", "updated_at", "expected_updated_at")
        read_only_fields = ("updated_at",)

    def validate(self, attrs):
        if not self.instance and "expected_updated_at" in attrs:
            raise serializers.ValidationError({"expected_updated_at": "Não informe versão ao criar um livro."})
        return attrs


class ChapterSerializer(serializers.ModelSerializer):
    expected_updated_at = serializers.DateTimeField(required=False, write_only=True)

    class Meta:
        model = WikiChapter
        fields = ("id", "book", "name", "description", "position", "updated_at", "expected_updated_at")
        read_only_fields = ("updated_at",)

    def validate(self, attrs):
        if not self.instance and "expected_updated_at" in attrs:
            raise serializers.ValidationError({"expected_updated_at": "Não informe versão ao criar um capítulo."})
        if self.instance and "expected_updated_at" not in attrs:
            raise serializers.ValidationError({"expected_updated_at": "Informe a versão carregada."})
        if self.instance and "book" in attrs and attrs["book"].pk != self.instance.book_id:
            raise serializers.ValidationError({"book": "O livro do capítulo não pode ser alterado."})
        return attrs


def validate_document(value):
    """Accept only the non-executable document subset supported by the renderer."""
    if not isinstance(value, dict) or len(json.dumps(value, ensure_ascii=False)) > 150000:
        raise serializers.ValidationError("Documento inválido ou muito grande.")
    count = 0
    assets = set()
    video_assets = set()
    image_assets = set()

    def valid_mark(mark):
        if mark in ({"type": "bold"}, {"type": "italic"}, {"type": "underline"}, {"type": "strike"}, {"type": "code"}):
            return True
        if not isinstance(mark, dict) or set(mark) != {"type", "attrs"} or mark["type"] != "link":
            return False
        attrs = mark["attrs"]
        if not isinstance(attrs, dict) or set(attrs) - {"href", "target", "rel", "class", "title"}:
            return False
        href = attrs.get("href")
        if not isinstance(href, str) or len(href) > 2048 or any(ord(c) < 33 or c == "\\" for c in href):
            return False
        try:
            url = urlsplit(href)
            return url.scheme == "https" and bool(url.hostname) and not url.username and not url.password and attrs.get("target") in (None, "_blank") and attrs.get("rel") in (None, "noopener noreferrer nofollow") and attrs.get("class") is None and attrs.get("title") is None
        except ValueError:
            return False

    def validate_marks(node):
        marks = node.get("marks", [])
        if not isinstance(marks, list) or any(not valid_mark(mark) for mark in marks):
            raise serializers.ValidationError("Formatação ainda não suportada.")

    def visit(node, depth=0):
        nonlocal count
        count += 1
        if count > 5000 or depth > 12 or not isinstance(node, dict):
            raise serializers.ValidationError("Estrutura de documento inválida.")
        kind = node.get("type")
        if not isinstance(kind, str):
            raise serializers.ValidationError("Tipo de conteúdo inválido.")
        if kind == "wikiImage":
            attrs = node.get("attrs")
            if set(node) != {"type", "attrs"} or not isinstance(attrs, dict) or not {"assetId", "alt"}.issubset(attrs) or set(attrs) - {"assetId", "alt", "caption", "size", "align"} or not isinstance(attrs["alt"], str) or not attrs["alt"].strip() or len(attrs["alt"]) > 300:
                raise serializers.ValidationError("Imagem inválida; informe uma descrição.")
            if not isinstance(attrs.get("caption", ""), str) or len(attrs.get("caption", "")) > 300 or attrs.get("size", "full") not in ("small", "medium", "full") or attrs.get("align", "left") not in ("left", "center", "right"):
                raise serializers.ValidationError("Apresentação da imagem inválida.")
            try:
                asset_id = uuid.UUID(attrs["assetId"])
                assets.add(asset_id)
                image_assets.add(asset_id)
            except (ValueError, TypeError, AttributeError):
                raise serializers.ValidationError("Identificador de imagem inválido.")
            return
        if kind == "wikiUploadedVideo":
            attrs = node.get("attrs")
            if set(node) != {"type", "attrs"} or not isinstance(attrs, dict) or set(attrs) != {"assetId", "title"} or not isinstance(attrs["title"], str) or not attrs["title"].strip() or len(attrs["title"]) > 200:
                raise serializers.ValidationError("Vídeo inválido; informe um título.")
            try:
                asset_id = uuid.UUID(attrs["assetId"])
                assets.add(asset_id)
                video_assets.add(asset_id)
            except (ValueError, TypeError, AttributeError):
                raise serializers.ValidationError("Identificador de vídeo inválido.")
            return
        if kind == "wikiVideo":
            attrs = node.get("attrs")
            if set(node) != {"type", "attrs"} or not isinstance(attrs, dict) or set(attrs) != {"provider", "videoId", "title"}:
                raise serializers.ValidationError("Vídeo inválido.")
            provider, video_id, title = attrs["provider"], attrs["videoId"], attrs["title"]
            if not isinstance(title, str) or not title.strip() or len(title) > 200 or not isinstance(video_id, str) or not isinstance(provider, str):
                raise serializers.ValidationError("Informe um vídeo e um título válidos.")
            if not ((provider == "youtube" and re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id)) or (provider == "vimeo" and re.fullmatch(r"[0-9]{1,12}", video_id))):
                raise serializers.ValidationError("Vídeo ou provedor não suportado.")
            return
        if kind == "text":
            if set(node) - {"type", "text", "marks"} or not isinstance(node.get("text"), str):
                raise serializers.ValidationError("Texto inválido.")
            validate_marks(node)
            return
        if kind == "hardBreak":
            if set(node) - {"type", "marks"}:
                raise serializers.ValidationError("Quebra de linha inválida.")
            validate_marks(node)
            return
        if kind not in {"doc", "paragraph", "heading", "bulletList", "orderedList", "listItem", "table", "tableRow", "tableHeader", "tableCell", "wikiCallout", "codeBlock"}:
            raise serializers.ValidationError("Tipo de conteúdo ainda não suportado.")
        permitted = {"type", "content"} | ({"attrs"} if kind in {"heading", "orderedList", "tableCell", "tableHeader", "wikiCallout", "codeBlock"} else set())
        if set(node) - permitted:
            raise serializers.ValidationError("Atributos de conteúdo não permitidos.")
        if kind == "heading" and node.get("attrs") not in ({"level": 2}, {"level": 3}):
            raise serializers.ValidationError("Nível de título inválido.")
        if kind == "orderedList" and node.get("attrs", {"start": 1, "type": None}) != {"start": 1, "type": None}:
            raise serializers.ValidationError("Lista inválida.")
        if kind == "wikiCallout" and node.get("attrs") not in ({"variant": "info"}, {"variant": "warning"}, {"variant": "success"}):
            raise serializers.ValidationError("Tipo de destaque inválido.")
        if kind == "codeBlock":
            attrs = node.get("attrs", {"language": None})
            if not isinstance(attrs, dict) or set(attrs) != {"language"} or not (attrs["language"] is None or isinstance(attrs["language"], str) and re.fullmatch(r"[A-Za-z0-9_+.-]{1,40}", attrs["language"])):
                raise serializers.ValidationError("Linguagem de código inválida.")
        if kind in {"tableCell", "tableHeader"}:
            attrs = node.get("attrs", {})
            if not isinstance(attrs, dict) or set(attrs) - {"colspan", "rowspan", "colwidth", "align"} or any(type(attrs.get(key, 1)) is not int or not 1 <= attrs.get(key, 1) <= 20 for key in ("colspan", "rowspan")) or attrs.get("colwidth") is not None or attrs.get("align") is not None:
                raise serializers.ValidationError("Célula de tabela inválida.")
        children = node.get("content", [])
        if not isinstance(children, list):
            raise serializers.ValidationError("Conteúdo inválido.")
        for child in children:
            visit(child, depth + 1)

    if value.get("type") != "doc":
        raise serializers.ValidationError("Documento deve começar com doc.")
    visit(value)
    if assets:
        types = dict(WikiAsset.objects.filter(id__in=assets).values_list("id", "content_type"))
        if len(types) != len(assets) or any(not types.get(asset_id, "").startswith("image/") for asset_id in image_assets) or any(types.get(asset_id) not in ("video/mp4", "video/webm") for asset_id in video_assets):
            raise serializers.ValidationError("Um dos arquivos não foi encontrado ou possui tipo inválido.")
    return value


def document_asset_ids(document):
    result = set()
    def visit(node):
        if node.get("type") in ("wikiImage", "wikiUploadedVideo"):
            result.add(node["attrs"]["assetId"])
        for child in node.get("content", []):
            visit(child)
    visit(document)
    return result


class ArticleSerializer(serializers.ModelSerializer):
    expected_version = serializers.IntegerField(min_value=1, required=False, write_only=True)
    is_published = serializers.SerializerMethodField()
    is_archived = serializers.SerializerMethodField()
    body = serializers.JSONField(validators=[validate_document])

    class Meta:
        model = WikiArticle
        fields = ("id", "book", "chapter", "slug", "title", "summary", "body", "position", "version", "expected_version", "is_published", "is_archived", "archived_at", "updated_at")
        read_only_fields = ("version", "archived_at", "updated_at")

    def get_is_published(self, article):
        return bool(article.published_revision_id and not article.archived_at)

    def get_is_archived(self, article):
        return bool(article.archived_at)

    def validate(self, attrs):
        if self.instance and "expected_version" not in attrs:
            raise serializers.ValidationError({"expected_version": "Informe a versão carregada."})
        if not self.instance and "expected_version" in attrs:
            raise serializers.ValidationError({"expected_version": "Não informe versão ao criar um artigo."})
        if self.instance and "slug" in attrs and attrs["slug"] != self.instance.slug:
            raise serializers.ValidationError({"slug": "O endereço não pode ser alterado nesta etapa."})
        book = attrs.get("book", self.instance.book if self.instance else None)
        chapter = attrs.get("chapter", self.instance.chapter if self.instance else None)
        if chapter and book and chapter.book_id != book.pk:
            raise serializers.ValidationError({"chapter": "O capítulo deve pertencer ao livro selecionado."})
        return attrs


class VersionSerializer(serializers.Serializer):
    expected_version = serializers.IntegerField(min_value=1)


class RevisionSerializer(serializers.ModelSerializer):
    is_current = serializers.SerializerMethodField()
    author = serializers.CharField(source="published_by.full_name", allow_null=True, read_only=True)

    class Meta:
        model = WikiRevision
        fields = ("id", "title", "summary", "book_name", "chapter_name", "chapter_position", "article_position", "created_at", "author", "is_current")

    def get_is_current(self, revision):
        return revision.pk == self.context["article"].published_revision_id


class RevisionDetailSerializer(RevisionSerializer):
    class Meta(RevisionSerializer.Meta):
        fields = RevisionSerializer.Meta.fields + ("body",)
