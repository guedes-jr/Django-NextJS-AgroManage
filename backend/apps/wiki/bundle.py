"""Move published wiki articles (with their private images and videos) between environments.

    python manage.py wiki_export_bundle <slug>... --out bundle.zip
    python manage.py wiki_import_bundle bundle.zip [--publish]

The bundle carries book, chapter and article metadata, the current body and every asset the body
references (same ids, so the document keeps pointing at them). Importing updates by slug and creates
a new published revision, like the "Publicar" button.
"""
import json
import zipfile

from django.core.files.base import ContentFile
from django.db import transaction

from .models import WikiArticle, WikiAsset, WikiBook, WikiChapter, WikiRevision
from .search import revision_search_text

FORMAT = 1


def _asset_ids(body):
    from .serializers import document_asset_ids

    return [str(item) for item in document_asset_ids(body)]


def export_bundle(slugs, path):
    articles = list(WikiArticle.objects.filter(slug__in=slugs).select_related("book", "chapter"))
    missing = set(slugs) - {item.slug for item in articles}
    if missing:
        raise ValueError(f"Artigos não encontrados: {', '.join(sorted(missing))}")
    manifest = {"format": FORMAT, "articles": [], "assets": []}
    seen = set()
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        for article in articles:
            manifest["articles"].append({
                "slug": article.slug, "title": article.title, "summary": article.summary, "body": article.body, "position": article.position,
                "book": {"slug": article.book.slug, "name": article.book.name, "description": article.book.description, "position": article.book.position},
                "chapter": {"name": article.chapter.name, "description": article.chapter.description, "position": article.chapter.position} if article.chapter else None,
            })
            for asset in WikiAsset.objects.filter(pk__in=_asset_ids(article.body)):
                if str(asset.pk) in seen:
                    continue
                seen.add(str(asset.pk))
                with asset.file.open("rb") as handle:
                    archive.writestr(f"assets/{asset.pk}", handle.read())
                manifest["assets"].append({"id": str(asset.pk), "content_type": asset.content_type})
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False))
    return len(articles), len(seen)


@transaction.atomic
def import_bundle(path, *, publish=True, user=None):
    with zipfile.ZipFile(path) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        if manifest.get("format") != FORMAT:
            raise ValueError("Formato de pacote desconhecido.")
        for item in manifest["assets"]:
            if not WikiAsset.objects.filter(pk=item["id"]).exists():
                asset = WikiAsset(id=item["id"], content_type=item["content_type"][:40], uploaded_by=user)
                asset.file.save(item["id"], ContentFile(archive.read(f"assets/{item['id']}")), save=False)
                asset.save()
        imported = []
        for data in manifest["articles"]:
            book, _ = WikiBook.objects.update_or_create(slug=data["book"]["slug"], defaults={key: data["book"][key] for key in ("name", "description", "position")})
            chapter = None
            if data["chapter"]:
                chapter, _ = WikiChapter.objects.update_or_create(book=book, name=data["chapter"]["name"], defaults={"description": data["chapter"]["description"], "position": data["chapter"]["position"]})
            article = WikiArticle.objects.filter(slug=data["slug"]).first() or WikiArticle(slug=data["slug"])
            article.book, article.chapter = book, chapter
            article.title, article.summary, article.body, article.position = data["title"], data["summary"], data["body"], data["position"]
            article.version = (article.version or 0) + 1 if article.pk else 1
            article.archived_at = None
            article.save()
            if publish:
                chapter_name = chapter.name if chapter else ""
                revision = WikiRevision.objects.create(
                    article=article, title=article.title, summary=article.summary, body=article.body, book_name=book.name, book_identity=book.pk,
                    book_slug=book.slug, chapter_name=chapter_name, chapter_position=chapter.position if chapter else None, article_position=article.position,
                    search_text=revision_search_text(article.title, article.summary, book.name, article.body, chapter_name), published_by=user)
                revision.assets.set(_asset_ids(article.body))
                article.published_revision = revision
                article.save(update_fields=("published_revision", "updated_at"))
            imported.append(article.slug)
    return imported
