from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from io import BytesIO
from tempfile import TemporaryDirectory
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from apps.platform_admin.models import PlatformStaffProfile
from apps.wiki.models import WikiArticle, WikiBook, WikiRevision
from django.utils import timezone


DOCUMENT = {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Conteúdo original"}]}]}


def close_test_stream(response):
    # Closing the response emits request_finished, which closes PostgreSQL's
    # connection while APITestCase is still inside its test transaction.
    response._resource_closers[0]()


class WikiPublicationTests(APITestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user(email="wiki@example.com", password="Pass-Example-123", full_name="Editor")
        PlatformStaffProfile.objects.create(user=self.owner, role=PlatformStaffProfile.Role.ADMIN)
        self.book = WikiBook.objects.create(name="Primeiros passos", slug="primeiros-passos")
        self.client.force_authenticate(self.owner)

    def create_article(self):
        response = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.pk), "slug": "como-comecar", "title": "Como começar", "summary": "Primeira versão", "body": DOCUMENT}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data

    def test_public_snapshot_never_leaks_draft_and_unpublish_removes_it(self):
        article = self.create_article()
        public_url = reverse("public-wiki-article-detail", args=["como-comecar"])
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(public_url).status_code, 404)
        self.client.force_authenticate(self.owner)
        published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": article["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        edited = self.client.patch(reverse("wiki-article-detail", args=[article["id"]]), {"title": "Título privado", "expected_version": published.data["version"]}, format="json")
        self.assertEqual(edited.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(public_url).data["title"], "Como começar")
        self.assertEqual(self.client.get(reverse("public-wiki-article-list"), {"search": "privado"}).data["count"], 0)
        self.client.force_authenticate(self.owner)
        response = self.client.post(reverse("wiki-article-unpublish", args=[article["id"]]), {"expected_version": edited.data["version"]}, format="json")
        self.assertEqual(response.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(public_url).status_code, 404)

    def test_search_uses_published_content_and_ignores_accents(self):
        article = self.create_article()
        detail = reverse("wiki-article-detail", args=[article["id"]])
        publish = reverse("wiki-article-publish", args=[article["id"]])
        body = {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Cadastro de "}, {"type": "text", "text": "água", "marks": [{"type": "bold"}]}]}, {"type": "wikiVideo", "attrs": {"provider": "vimeo", "videoId": "123456", "title": "Manejo de pastagem"}}]}
        edit = self.client.patch(detail, {"body": body, "expected_version": 1}, format="json")
        published = self.client.post(publish, {"expected_version": edit.data["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        new_body = {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "conteúdo secreto"}]}]}
        draft = self.client.patch(detail, {"body": new_body, "expected_version": published.data["version"]}, format="json")
        self.assertEqual(draft.status_code, 200)
        self.client.force_authenticate(None)
        public_url = reverse("public-wiki-article-list")
        for query in ("CADASTRO DE AGUA", "manejo de pastagem", "primeiros passos"):
            with self.subTest(query=query):
                self.assertEqual(self.client.get(public_url, {"search": query}).data["count"], 1)
        self.assertEqual(self.client.get(public_url, {"search": "conteudo secreto"}).data["count"], 0)
        self.client.force_authenticate(self.owner)
        republished = self.client.post(publish, {"expected_version": draft.data["version"]}, format="json")
        self.assertEqual(republished.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(public_url, {"search": "cadastro de agua"}).data["count"], 0)
        self.assertEqual(self.client.get(public_url, {"search": "conteúdo secreto"}).data["count"], 1)

    def test_conflict_and_unsupported_document_are_rejected(self):
        article = self.create_article()
        url = reverse("wiki-article-detail", args=[article["id"]])
        self.assertEqual(self.client.patch(url, {"title": "Novo", "expected_version": 1}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(url, {"title": "Outro", "expected_version": 1}, format="json").status_code, 409)
        invalid = {"type": "doc", "content": [{"type": "html", "content": "<script>alert(1)</script>"}]}
        self.assertEqual(self.client.patch(url, {"body": invalid, "expected_version": 2}, format="json").status_code, 400)
        unsafe_mark = {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "link", "marks": [{"type": "link", "attrs": {"href": "javascript:alert(1)"}}]}]}]}
        self.assertEqual(self.client.patch(url, {"body": unsafe_mark, "expected_version": 2}, format="json").status_code, 400)

    def test_valid_formatted_text_round_trips(self):
        article = self.create_article()
        doc = {"type": "doc", "content": [{"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Guia", "marks": [{"type": "bold"}]}]}]}
        response = self.client.patch(reverse("wiki-article-detail", args=[article["id"]]), {"body": doc, "expected_version": 1}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["body"], doc)
        response = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": response.data["version"]}, format="json")
        self.assertEqual(response.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"])).data["body"], doc)

    def test_links_and_tables_are_published_and_unsafe_links_rejected(self):
        article = self.create_article()
        cell = {"type": "tableHeader", "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None, "align": None}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Ajuda", "marks": [{"type": "link", "attrs": {"href": "https://example.com/ajuda", "target": "_blank", "rel": "noopener noreferrer nofollow", "class": None, "title": None}}]}]}]}
        doc = {"type": "doc", "content": [{"type": "table", "content": [{"type": "tableRow", "content": [cell]}]}]}
        url = reverse("wiki-article-detail", args=[article["id"]])
        response = self.client.patch(url, {"body": doc, "expected_version": 1}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": response.data["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        cell["content"][0]["content"][0]["marks"][0]["attrs"]["href"] = "https://example.com\\@evil.example/"
        self.assertEqual(self.client.patch(url, {"body": doc, "expected_version": published.data["version"]}, format="json").status_code, 400)
        self.client.force_authenticate(None)
        public = self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"]))
        self.assertEqual(public.data["body"]["content"][0]["content"][0]["content"][0]["content"][0]["content"][0]["marks"][0]["attrs"]["href"], "https://example.com/ajuda")

    def test_merged_table_cells_round_trip_and_reject_excessive_spans(self):
        article = self.create_article()
        detail = reverse("wiki-article-detail", args=[article["id"]])
        merged = {"type": "tableHeader", "attrs": {"colspan": 2, "rowspan": 1, "colwidth": None, "align": None}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Cabeçalho"}]}]}
        cell = {"type": "tableCell", "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None, "align": None}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Valor"}]}]}
        body = {"type": "doc", "content": [{"type": "table", "content": [{"type": "tableRow", "content": [merged]}, {"type": "tableRow", "content": [cell, cell]}]}]}
        edited = self.client.patch(detail, {"body": body, "expected_version": 1}, format="json")
        self.assertEqual(edited.status_code, 200, edited.data)
        published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edited.data["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        invalid_cell = {**merged, "attrs": {**merged["attrs"], "colspan": 21}}
        invalid = {"type": "doc", "content": [{"type": "table", "content": [{"type": "tableRow", "content": [invalid_cell]}]}]}
        self.assertEqual(self.client.patch(detail, {"body": invalid, "expected_version": published.data["version"]}, format="json").status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"])).data["body"], body)

    def test_editor_formats_publish_safely_and_remain_searchable(self):
        article = self.create_article()
        url = reverse("wiki-article-detail", args=[article["id"]])
        body = {"type": "doc", "content": [
            {"type": "wikiCallout", "attrs": {"variant": "warning"}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Atenção à vacinação", "marks": [{"type": "underline"}, {"type": "strike"}]}, {"type": "hardBreak", "marks": [{"type": "bold"}]}, {"type": "text", "text": "orientação"}]}]},
            {"type": "codeBlock", "attrs": {"language": None}, "content": [{"type": "text", "text": "<script>alert(1)</script>\nsegunda linha"}]},
            {"type": "paragraph", "content": [{"type": "text", "text": "comando", "marks": [{"type": "code"}]}]},
        ]}
        edited = self.client.patch(url, {"body": body, "expected_version": 1}, format="json")
        self.assertEqual(edited.status_code, 200, edited.data)
        published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edited.data["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        invalid = {"type": "doc", "content": [{"type": "wikiCallout", "attrs": {"variant": "javascript:alert(1)"}, "content": [{"type": "paragraph"}]}]}
        self.assertEqual(self.client.patch(url, {"body": invalid, "expected_version": published.data["version"]}, format="json").status_code, 400)
        invalid_code = {"type": "doc", "content": [{"type": "codeBlock", "attrs": {"language": "<script>"}}]}
        self.assertEqual(self.client.patch(url, {"body": invalid_code, "expected_version": published.data["version"]}, format="json").status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"])).data["body"], body)
        self.assertEqual(self.client.get(reverse("public-wiki-article-list"), {"search": "vacinacao"}).data["count"], 1)

    def test_video_validation_and_public_snapshot(self):
        article = self.create_article()
        url = reverse("wiki-article-detail", args=[article["id"]])
        video = {"type": "wikiVideo", "attrs": {"provider": "youtube", "videoId": "dQw4w9WgXcQ", "title": "Apresentação"}}
        doc = {"type": "doc", "content": [video]}
        edited = self.client.patch(url, {"body": doc, "expected_version": 1}, format="json")
        self.assertEqual(edited.status_code, 200, edited.data)
        published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edited.data["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        invalid_values = [
            {"provider": "youtube", "videoId": "javascript:alert(1)", "title": "Vídeo"},
            {"provider": "evil.example", "videoId": "dQw4w9WgXcQ", "title": "Vídeo"},
            {"provider": "vimeo", "videoId": "12/34", "title": "Vídeo"},
            {"provider": "vimeo", "videoId": "123456", "title": " "},
        ]
        for attrs in invalid_values:
            with self.subTest(attrs=attrs):
                response = self.client.patch(url, {"body": {"type": "doc", "content": [{"type": "wikiVideo", "attrs": attrs}]}, "expected_version": published.data["version"]}, format="json")
                self.assertEqual(response.status_code, 400)
        vimeo = {"type": "doc", "content": [{"type": "wikiVideo", "attrs": {"provider": "vimeo", "videoId": "123456", "title": "Novo vídeo"}}]}
        draft = self.client.patch(url, {"body": vimeo, "expected_version": published.data["version"]}, format="json")
        self.assertEqual(draft.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"])).data["body"], doc)

    def test_only_platform_admin_can_manage(self):
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(reverse("wiki-article-list")).status_code, (401, 403))
        support = get_user_model().objects.create_user(email="wiki-support@example.com", password="Pass-Example-123", full_name="Suporte")
        PlatformStaffProfile.objects.create(user=support, role=PlatformStaffProfile.Role.SUPPORT)
        self.client.force_authenticate(support)
        self.assertEqual(self.client.get(reverse("wiki-article-list")).status_code, 403)

    def test_public_books_use_only_published_snapshot_names(self):
        article = self.create_article()
        other = WikiBook.objects.create(name="Assunto privado", slug="assunto-privado")
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("public-wiki-book-list")).data["results"], [])
        self.client.force_authenticate(self.owner)
        published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": 1}, format="json")
        self.assertEqual(published.status_code, 200)
        edit = self.client.patch(reverse("wiki-article-detail", args=[article["id"]]), {"book": str(other.id), "expected_version": published.data["version"]}, format="json")
        self.assertEqual(edit.status_code, 200)
        self.client.force_authenticate(None)
        books = self.client.get(reverse("public-wiki-book-list"))
        self.assertEqual(books.data["results"], [{"name": "Primeiros passos", "book_id": str(self.book.id), "book_slug": "primeiros-passos", "article_count": 1}])
        articles = self.client.get(reverse("public-wiki-article-list"), {"book": "Primeiros passos"})
        self.assertEqual(articles.data["count"], 1)
        self.assertEqual(self.client.get(reverse("public-wiki-article-list"), {"book": "Assunto privado"}).data["count"], 0)
        self.client.force_authenticate(self.owner)
        republished = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edit.data["version"]}, format="json")
        self.assertEqual(republished.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("public-wiki-book-list")).data["results"], [{"name": "Assunto privado", "book_id": str(other.id), "book_slug": "assunto-privado", "article_count": 1}])

    def test_edit_book_preserves_published_name_until_republication(self):
        article = self.create_article()
        publish_url = reverse("wiki-article-publish", args=[article["id"]])
        first = self.client.post(publish_url, {"expected_version": 1}, format="json")
        changed = self.client.patch(reverse("wiki-book-detail", args=[self.book.id]), {"name": "Nome atualizado", "description": "Descrição", "position": 3}, format="json")
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(changed.data["position"], 3)
        self.client.force_authenticate(None)
        public_url = reverse("public-wiki-article-detail", args=["como-comecar"])
        self.assertEqual(self.client.get(public_url).data["book_name"], "Primeiros passos")
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(publish_url, {"expected_version": first.data["version"]}, format="json").status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(public_url).data["book_name"], "Nome atualizado")

    def test_chapters_are_bound_to_books_and_publication_snapshots(self):
        chapter_url = reverse("wiki-chapter-list")
        chapter = self.client.post(chapter_url, {"book": str(self.book.id), "name": "Introdução", "position": 2}, format="json")
        self.assertEqual(chapter.status_code, 201, chapter.data)
        duplicate = self.client.post(chapter_url, {"book": str(self.book.id), "name": "Introdução"}, format="json")
        self.assertEqual(duplicate.status_code, 400)
        book2 = WikiBook.objects.create(name="Outro", slug="outro")
        article = self.create_article()
        article_url = reverse("wiki-article-detail", args=[article["id"]])
        mismatched = self.client.patch(article_url, {"book": str(book2.id), "chapter": chapter.data["id"], "expected_version": 1}, format="json")
        self.assertEqual(mismatched.status_code, 400)
        edit = self.client.patch(article_url, {"chapter": chapter.data["id"], "position": 4, "expected_version": 1}, format="json")
        self.assertEqual(edit.status_code, 200, edit.data)
        publish_url = reverse("wiki-article-publish", args=[article["id"]])
        published = self.client.post(publish_url, {"expected_version": edit.data["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        self.assertEqual(self.client.patch(article_url, {"book": str(book2.id), "expected_version": published.data["version"]}, format="json").status_code, 400)
        chapter_detail = reverse("wiki-chapter-detail", args=[chapter.data["id"]])
        changed = self.client.patch(chapter_detail, {"name": "Preparação", "position": 1, "expected_updated_at": chapter.data["updated_at"]}, format="json")
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(self.client.patch(chapter_detail, {"name": "Conflito", "expected_updated_at": chapter.data["updated_at"]}, format="json").status_code, 409)
        self.client.force_authenticate(None)
        public_url = reverse("public-wiki-article-detail", args=["como-comecar"])
        self.assertEqual(self.client.get(public_url).data["chapter_name"], "Introdução")
        self.assertEqual(self.client.get(reverse("public-wiki-article-list"), {"search": "introducao"}).data["count"], 1)
        self.assertIn(self.client.get(chapter_url).status_code, (401, 403))
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(publish_url, {"expected_version": published.data["version"]}, format="json").status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(public_url).data["chapter_name"], "Preparação")
        self.assertEqual(self.client.get(reverse("public-wiki-article-list"), {"search": "preparacao"}).data["count"], 1)

    def test_public_book_order_uses_published_chapter_and_article_positions(self):
        chapter = self.client.post(reverse("wiki-chapter-list"), {"book": str(self.book.id), "name": "Guia", "position": 1}, format="json")
        first = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.id), "chapter": chapter.data["id"], "slug": "z-artigo", "title": "Primeiro", "position": 1, "body": DOCUMENT}, format="json")
        second = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.id), "chapter": chapter.data["id"], "slug": "a-artigo", "title": "Segundo", "position": 2, "body": DOCUMENT}, format="json")
        loose = self.create_article()
        for item in (first.data, second.data, loose):
            self.assertEqual(self.client.post(reverse("wiki-article-publish", args=[item["id"]]), {"expected_version": item["version"]}, format="json").status_code, 200)
        self.client.force_authenticate(None)
        result = self.client.get(reverse("public-wiki-article-list"), {"book": "Primeiros passos"})
        self.assertEqual([item["slug"] for item in result.data["results"]], ["z-artigo", "a-artigo", "como-comecar"])
        self.assertEqual([item["chapter_name"] for item in result.data["results"]], ["Guia", "Guia", ""])

    def test_sitemap_exposes_only_currently_published_slugs_and_dates(self):
        article = self.create_article()
        self.client.post(reverse("wiki-article-list"), {"book": str(self.book.pk), "slug": "privado", "title": "Rascunho", "body": DOCUMENT}, format="json")
        publish_url = reverse("wiki-article-publish", args=[article["id"]])
        published = self.client.post(publish_url, {"expected_version": article["version"]}, format="json")
        self.assertEqual(published.status_code, 200)
        self.client.force_authenticate(None)
        sitemap_url = reverse("public-wiki-sitemap-list")
        response = self.client.get(sitemap_url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.data["count"], 1)
        entry = response.data["results"][0]
        self.assertEqual(set(entry), {"slug", "published_at"})
        self.assertEqual(entry["slug"], "como-comecar")
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(reverse("wiki-article-unpublish", args=[article["id"]]), {"expected_version": published.data["version"]}, format="json").status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(sitemap_url).data["count"], 0)

    def test_admin_article_filters_combine_search_book_and_publication(self):
        article = self.create_article()
        other_book = WikiBook.objects.create(name="Outro", slug="outro")
        same = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.pk), "slug": "ordenha-guia", "title": "Ordenha guia", "body": DOCUMENT}, format="json")
        other = self.client.post(reverse("wiki-article-list"), {"book": str(other_book.pk), "slug": "ordenha-diaria", "title": "Ordenha diária", "body": DOCUMENT}, format="json")
        self.assertEqual(same.status_code, 201)
        self.assertEqual(other.status_code, 201)
        self.assertEqual(self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": 1}, format="json").status_code, 200)
        url = reverse("wiki-article-list")
        result = self.client.get(url, {"search": "Ordenha", "book": str(self.book.id), "publication": "unpublished"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data["count"], 1)
        self.assertEqual(result.data["results"][0]["slug"], "ordenha-guia")
        self.assertEqual(self.client.get(url, {"book": str(self.book.id), "publication": "published"}).data["count"], 1)
        self.assertEqual(self.client.get(url, {"book": str(other_book.id), "publication": "unpublished"}).data["count"], 1)
        self.assertEqual(self.client.get(url, {"book": "invalido"}).status_code, 400)
        self.assertEqual(self.client.get(url, {"publication": "invalid"}).status_code, 400)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(url, {"publication": "unpublished"}).status_code, (401, 403))

    def test_book_updates_reject_stale_versions(self):
        url = reverse("wiki-book-detail", args=[self.book.id])
        initial = self.client.get(url)
        version = initial.data["updated_at"]
        updated = self.client.patch(url, {"description": "Primeira alteração", "expected_updated_at": version}, format="json")
        self.assertEqual(updated.status_code, 200)
        stale = self.client.patch(url, {"name": "Edição antiga", "expected_updated_at": version}, format="json")
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(self.client.get(url).data["name"], "Primeiros passos")
        self.assertEqual(self.client.get(url).data["description"], "Primeira alteração")
        rejected = self.client.post(reverse("wiki-book-list"), {"name": "Novo", "slug": "novo", "expected_updated_at": version}, format="json")
        self.assertEqual(rejected.status_code, 400)

    def test_public_books_separate_same_names_without_exposing_draft_moves(self):
        other = WikiBook.objects.create(name=self.book.name, slug="mesmo-nome")
        first = self.create_article()
        second = self.client.post(reverse("wiki-article-list"), {"book": str(other.id), "slug": "outro-livro", "title": "Outro livro", "body": DOCUMENT}, format="json").data
        legacy = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.id), "slug": "legado", "title": "Antigo", "body": DOCUMENT}, format="json").data
        for item in (first, second, legacy):
            self.assertEqual(self.client.post(reverse("wiki-article-publish", args=[item["id"]]), {"expected_version": item["version"]}, format="json").status_code, 200)
        WikiRevision.objects.filter(article_id=legacy["id"]).update(book_identity=None, book_slug="")
        moved = self.client.patch(reverse("wiki-article-detail", args=[first["id"]]), {"book": str(other.id), "expected_version": 2}, format="json")
        self.assertEqual(moved.status_code, 200)
        self.client.force_authenticate(None)
        books = self.client.get(reverse("public-wiki-book-list")).data["results"]
        self.assertEqual(len(books), 3)
        self.assertEqual({row["book_id"] for row in books}, {str(self.book.id), str(other.id), None})
        list_url = reverse("public-wiki-article-list")
        self.assertEqual(self.client.get(list_url, {"book": self.book.name, "book_id": str(self.book.id)}).data["count"], 1)
        self.assertEqual(self.client.get(list_url, {"book": self.book.name, "book_id": str(other.id)}).data["count"], 1)
        self.assertEqual(self.client.get(list_url, {"book": self.book.name, "legacy": "1"}).data["count"], 1)
        self.assertEqual(self.client.get(list_url, {"book": self.book.name}).data["count"], 3)
        self.assertEqual(self.client.get(list_url, {"book_id": "invalido"}).status_code, 400)
        public = self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"]))
        self.assertEqual(public.data["book_id"], str(self.book.id))
        self.assertEqual(self.client.get(reverse("public-wiki-article-related", args=["como-comecar"])).data, [])

    def test_related_articles_only_include_published_snapshots_from_same_book(self):
        article = self.create_article()
        other_book = WikiBook.objects.create(name="Outro assunto", slug="outro-assunto")
        related = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.pk), "slug": "guia-relacionado", "title": "Guia publicado", "summary": "Resumo público", "body": DOCUMENT}, format="json")
        draft = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.pk), "slug": "guia-privado", "title": "Guia privado", "body": DOCUMENT}, format="json")
        different = self.client.post(reverse("wiki-article-list"), {"book": str(other_book.pk), "slug": "outro-livro", "title": "Outro", "body": DOCUMENT}, format="json")
        for item in (article, related.data, different.data):
            self.assertEqual(self.client.post(reverse("wiki-article-publish", args=[item["id"]]), {"expected_version": item["version"]}, format="json").status_code, 200)
        self.assertEqual(draft.status_code, 201)
        edited = self.client.patch(reverse("wiki-article-detail", args=[related.data["id"]]), {"book": str(other_book.pk), "title": "Título em rascunho", "expected_version": 2}, format="json")
        self.assertEqual(edited.status_code, 200)
        self.client.force_authenticate(None)
        response = self.client.get(reverse("public-wiki-article-related", args=["como-comecar"]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [{"slug": "guia-relacionado", "title": "Guia publicado", "summary": "Resumo público"}])
        self.assertEqual(self.client.get(reverse("public-wiki-article-related", args=["guia-privado"])).status_code, 404)

    def test_restore_revision_changes_only_draft_and_checks_version_and_ownership(self):
        article = self.create_article()
        publish_url = reverse("wiki-article-publish", args=[article["id"]])
        detail_url = reverse("wiki-article-detail", args=[article["id"]])
        first = self.client.post(publish_url, {"expected_version": 1}, format="json")
        edit = self.client.patch(detail_url, {"title": "Segunda versão", "expected_version": first.data["version"]}, format="json")
        second = self.client.post(publish_url, {"expected_version": edit.data["version"]}, format="json")
        history_url = reverse("wiki-article-revisions", args=[article["id"]])
        history = self.client.get(history_url)
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.data["count"], 2)
        self.assertTrue(history.data["results"][0]["is_current"])
        revision_id = history.data["results"][1]["id"]
        preview_url = reverse("wiki-article-revision-detail", args=[article["id"], revision_id])
        preview = self.client.get(preview_url)
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.data["title"], "Como começar")
        self.assertEqual(preview.data["body"], DOCUMENT)
        restore_url = reverse("wiki-article-restore-revision", args=[article["id"], revision_id])
        self.assertEqual(self.client.post(restore_url, {"expected_version": 1}, format="json").status_code, 409)
        other = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.pk), "slug": "outro", "title": "Outro", "body": DOCUMENT}, format="json")
        cross_url = reverse("wiki-article-restore-revision", args=[other.data["id"], revision_id])
        self.assertEqual(self.client.post(cross_url, {"expected_version": 1}, format="json").status_code, 404)
        self.assertEqual(self.client.get(reverse("wiki-article-revision-detail", args=[other.data["id"], revision_id])).status_code, 404)
        restored = self.client.post(restore_url, {"expected_version": second.data["version"]}, format="json")
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertEqual(restored.data["title"], "Como começar")
        self.assertEqual(str(restored.data["book"]), str(self.book.pk))
        self.assertEqual(restored.data["version"], second.data["version"] + 1)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(history_url).status_code, (401, 403))
        self.assertIn(self.client.get(preview_url).status_code, (401, 403))
        self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"])).data["title"], "Segunda versão")

    def test_images_follow_current_published_revision(self):
        with TemporaryDirectory() as storage, override_settings(SUPPORT_ATTACHMENT_ROOT=storage):
            data = BytesIO()
            Image.new("RGB", (3, 3), "green").save(data, format="GIF")
            response = self.client.post(reverse("wiki-media-upload"), {"file": SimpleUploadedFile("image.gif", data.getvalue(), content_type="image/gif")})
            self.assertEqual(response.status_code, 201, response.data)
            image_id = response.data["id"]
            private_url = reverse("wiki-media-private", args=[image_id])
            public_url = reverse("wiki-media-public", args=[image_id])
            private = self.client.get(private_url)
            self.assertEqual(private.status_code, 200)
            close_test_stream(private)
            article = self.create_article()
            image_doc = {"type": "doc", "content": [{"type": "wikiImage", "attrs": {"assetId": image_id, "alt": "Imagem de exemplo"}}]}
            edit = self.client.patch(reverse("wiki-article-detail", args=[article["id"]]), {"body": image_doc, "expected_version": 1}, format="json")
            self.assertEqual(edit.status_code, 200, edit.data)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(public_url).status_code, 404)
            self.assertIn(self.client.get(private_url).status_code, (401, 403))
            self.client.force_authenticate(self.owner)
            published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edit.data["version"]}, format="json")
            self.assertEqual(published.status_code, 200)
            self.client.force_authenticate(None)
            public = self.client.get(public_url)
            self.assertEqual(public.status_code, 200)
            self.assertEqual(public["Content-Type"], "image/gif")
            self.assertIn("no-store", public["Cache-Control"])
            close_test_stream(public)
            self.client.force_authenticate(self.owner)
            edited = self.client.patch(reverse("wiki-article-detail", args=[article["id"]]), {"body": DOCUMENT, "expected_version": published.data["version"]}, format="json")
            self.assertEqual(edited.status_code, 200)
            self.client.force_authenticate(None)
            still_public = self.client.get(public_url)
            self.assertEqual(still_public.status_code, 200)
            close_test_stream(still_public)
            self.client.force_authenticate(self.owner)
            republished = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edited.data["version"]}, format="json")
            self.assertEqual(republished.status_code, 200)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(public_url).status_code, 404)
            self.client.force_authenticate(self.owner)
            removed = self.client.post(reverse("wiki-article-unpublish", args=[article["id"]]), {"expected_version": republished.data["version"]}, format="json")
            self.assertEqual(removed.status_code, 200)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(public_url).status_code, 404)

    def test_uploaded_video_is_private_until_published_and_supports_ranges(self):
        with TemporaryDirectory() as storage, override_settings(SUPPORT_ATTACHMENT_ROOT=storage):
            content = b"\x00\x00\x00\x18ftypisom" + b"0123456789abcdef"
            response = self.client.post(reverse("wiki-media-upload"), {"kind": "video", "file": SimpleUploadedFile("video.mp4", content, content_type="video/mp4")})
            self.assertEqual(response.status_code, 201, response.data)
            asset_id = response.data["id"]
            public_url = reverse("wiki-media-public", args=[asset_id])
            article = self.create_article()
            video_doc = {"type": "doc", "content": [{"type": "wikiUploadedVideo", "attrs": {"assetId": asset_id, "title": "Tutorial"}}]}
            detail = reverse("wiki-article-detail", args=[article["id"]])
            edit = self.client.patch(detail, {"body": video_doc, "expected_version": 1}, format="json")
            self.assertEqual(edit.status_code, 200, edit.data)
            wrong_type = {"type": "doc", "content": [{"type": "wikiImage", "attrs": {"assetId": asset_id, "alt": "Imagem"}}]}
            self.assertEqual(self.client.patch(detail, {"body": wrong_type, "expected_version": edit.data["version"]}, format="json").status_code, 400)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(public_url).status_code, 404)
            self.client.force_authenticate(self.owner)
            published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edit.data["version"]}, format="json")
            self.assertEqual(published.status_code, 200)
            self.client.force_authenticate(None)
            partial = self.client.get(public_url, HTTP_RANGE="bytes=4-11")
            self.assertEqual(partial.status_code, 206)
            self.assertEqual(partial["Content-Range"], f"bytes 4-11/{len(content)}")
            self.assertEqual(b"".join(partial.streaming_content), content[4:12])
            self.assertEqual(self.client.get(public_url, HTTP_RANGE="bytes=999-").status_code, 416)
            self.client.force_authenticate(self.owner)
            unpublished = self.client.post(reverse("wiki-article-unpublish", args=[article["id"]]), {"expected_version": published.data["version"]}, format="json")
            self.assertEqual(unpublished.status_code, 200)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(public_url).status_code, 404)

    def test_invalid_video_upload_is_rejected(self):
        response = self.client.post(reverse("wiki-media-upload"), {"kind": "video", "file": SimpleUploadedFile("video.mp4", b"not a video", content_type="video/mp4")})
        self.assertEqual(response.status_code, 400)

    def test_archive_removes_public_access_and_restores_only_as_draft(self):
        with TemporaryDirectory() as storage, override_settings(SUPPORT_ATTACHMENT_ROOT=storage):
            data = BytesIO()
            Image.new("RGB", (3, 3), "green").save(data, format="PNG")
            uploaded = self.client.post(reverse("wiki-media-upload"), {"file": SimpleUploadedFile("imagem.png", data.getvalue(), content_type="image/png")})
            self.assertEqual(uploaded.status_code, 201)
            body = {"type": "doc", "content": [{"type": "wikiImage", "attrs": {"assetId": uploaded.data["id"], "alt": "Imagem"}}]}
            first = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.id), "slug": "primeiro", "title": "Primeiro", "body": body}, format="json").data
            second = self.client.post(reverse("wiki-article-list"), {"book": str(self.book.id), "slug": "segundo", "title": "Segundo", "body": body}, format="json").data
            first_pub = self.client.post(reverse("wiki-article-publish", args=[first["id"]]), {"expected_version": first["version"]}, format="json")
            second_pub = self.client.post(reverse("wiki-article-publish", args=[second["id"]]), {"expected_version": second["version"]}, format="json")
            self.assertEqual(first_pub.status_code, 200)
            self.assertEqual(second_pub.status_code, 200)
            archive_url = reverse("wiki-article-archive", args=[first["id"]])
            self.assertEqual(self.client.post(archive_url, {"expected_version": 1}, format="json").status_code, 409)
            archived = self.client.post(archive_url, {"expected_version": first_pub.data["version"]}, format="json")
            self.assertEqual(archived.status_code, 200)
            self.assertTrue(archived.data["is_archived"])
            self.assertFalse(archived.data["is_published"])
            self.assertEqual(self.client.get(reverse("wiki-article-list")).data["count"], 1)
            self.assertEqual(self.client.get(reverse("wiki-article-list"), {"archive": "archived"}).data["count"], 1)
            self.assertEqual(self.client.get(reverse("wiki-article-list"), {"archive": "all"}).data["count"], 2)
            self.assertEqual(self.client.patch(reverse("wiki-article-detail", args=[first["id"]]), {"title": "Não permitido", "expected_version": archived.data["version"]}, format="json").status_code, 400)
            self.assertEqual(self.client.post(reverse("wiki-article-publish", args=[first["id"]]), {"expected_version": archived.data["version"]}, format="json").status_code, 400)
            self.assertEqual(self.client.get(reverse("wiki-article-revisions", args=[first["id"]])).data["count"], 1)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["primeiro"])).status_code, 404)
            self.assertEqual(self.client.get(reverse("public-wiki-sitemap-list")).data["count"], 1)
            media_url = reverse("wiki-media-public", args=[uploaded.data["id"]])
            shared = self.client.get(media_url)
            self.assertEqual(shared.status_code, 200)
            close_test_stream(shared)
            self.client.force_authenticate(self.owner)
            second_archived = self.client.post(reverse("wiki-article-archive", args=[second["id"]]), {"expected_version": second_pub.data["version"]}, format="json")
            self.assertEqual(second_archived.status_code, 200)
            previous_revision = WikiRevision.objects.filter(article_id=second["id"]).first()
            WikiArticle.objects.filter(pk=second["id"]).update(published_revision=previous_revision)
            self.assertEqual(self.client.get(reverse("wiki-article-list"), {"archive": "archived", "publication": "published"}).data["count"], 0)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(media_url).status_code, 404)
            self.client.force_authenticate(self.owner)
            recovery_url = reverse("wiki-article-unarchive", args=[first["id"]])
            self.assertEqual(self.client.post(recovery_url, {"expected_version": 1}, format="json").status_code, 409)
            recovered = self.client.post(recovery_url, {"expected_version": archived.data["version"]}, format="json")
            self.assertEqual(recovered.status_code, 200)
            self.assertFalse(recovered.data["is_archived"])
            self.assertFalse(recovered.data["is_published"])
            self.assertEqual(recovered.data["body"], body)
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["primeiro"])).status_code, 404)
            self.assertEqual(self.client.get(media_url).status_code, 404)
            self.client.force_authenticate(self.owner)
            self.assertEqual(self.client.post(reverse("wiki-article-publish", args=[first["id"]]), {"expected_version": recovered.data["version"]}, format="json").status_code, 200)
            self.client.force_authenticate(None)
            response = self.client.get(media_url)
            self.assertEqual(response.status_code, 200)
            close_test_stream(response)

    def test_archived_article_never_exposes_an_attached_public_revision(self):
        article = self.create_article()
        self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": 1}, format="json")
        WikiArticle.objects.filter(pk=article["id"]).update(archived_at=timezone.now())
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"])).status_code, 404)
        self.assertEqual(self.client.get(reverse("public-wiki-sitemap-list")).data["count"], 0)
        self.assertEqual(self.client.get(reverse("public-wiki-book-list")).data["count"], 0)

    def test_image_layout_caption_and_description_are_published_as_snapshot(self):
        with TemporaryDirectory() as storage, override_settings(SUPPORT_ATTACHMENT_ROOT=storage):
            image = BytesIO()
            Image.new("RGB", (3, 3), "green").save(image, format="PNG")
            uploaded = self.client.post(reverse("wiki-media-upload"), {"file": SimpleUploadedFile("image.png", image.getvalue(), content_type="image/png")})
            self.assertEqual(uploaded.status_code, 201)
            article = self.create_article()
            detail = reverse("wiki-article-detail", args=[article["id"]])
            attrs = {"assetId": uploaded.data["id"], "alt": "Tanque de leite", "caption": "Área de resfriamento", "size": "small", "align": "right"}
            body = {"type": "doc", "content": [{"type": "wikiImage", "attrs": attrs}]}
            edited = self.client.patch(detail, {"body": body, "expected_version": 1}, format="json")
            self.assertEqual(edited.status_code, 200, edited.data)
            published = self.client.post(reverse("wiki-article-publish", args=[article["id"]]), {"expected_version": edited.data["version"]}, format="json")
            self.assertEqual(published.status_code, 200)
            invalid = {"type": "doc", "content": [{"type": "wikiImage", "attrs": {**attrs, "size": "url(javascript:alert(1))"}}]}
            self.assertEqual(self.client.patch(detail, {"body": invalid, "expected_version": published.data["version"]}, format="json").status_code, 400)
            draft_body = {"type": "doc", "content": [{"type": "wikiImage", "attrs": {**attrs, "alt": "Descrição privada", "caption": "Legenda privada", "align": "center"}}]}
            self.assertEqual(self.client.patch(detail, {"body": draft_body, "expected_version": published.data["version"]}, format="json").status_code, 200)
            self.client.force_authenticate(None)
            public = self.client.get(reverse("public-wiki-article-detail", args=["como-comecar"]))
            self.assertEqual(public.data["body"], body)
            self.assertEqual(self.client.get(reverse("public-wiki-article-list"), {"search": "area de resfriamento"}).data["count"], 1)
            self.assertEqual(self.client.get(reverse("public-wiki-article-list"), {"search": "legenda privada"}).data["count"], 0)

    def test_invalid_image_upload_and_unknown_image_are_rejected(self):
        response = self.client.post(reverse("wiki-media-upload"), {"file": SimpleUploadedFile("image.gif", b"<svg>not an image</svg>", content_type="image/gif")})
        self.assertEqual(response.status_code, 400)
        article = self.create_article()
        body = {"type": "doc", "content": [{"type": "wikiImage", "attrs": {"assetId": "00000000-0000-0000-0000-000000000000", "alt": "Imagem"}}]}
        response = self.client.patch(reverse("wiki-article-detail", args=[article["id"]]), {"body": body, "expected_version": 1}, format="json")
        self.assertEqual(response.status_code, 400)
