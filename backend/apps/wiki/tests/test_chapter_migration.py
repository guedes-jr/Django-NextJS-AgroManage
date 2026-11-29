from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class WikiChapterMigrationTests(TransactionTestCase):
    migrate_from = ("wiki", "0004_backfill_revision_search")
    migrate_to = ("wiki", "0005_wikirevision_article_position_and_more")

    def test_existing_publications_remain_without_chapter(self):
        executor = MigrationExecutor(connection)
        try:
            executor.migrate([self.migrate_from])
            old_apps = executor.loader.project_state([self.migrate_from]).apps
            Book = old_apps.get_model("wiki", "WikiBook")
            Article = old_apps.get_model("wiki", "WikiArticle")
            Revision = old_apps.get_model("wiki", "WikiRevision")
            book = Book.objects.create(name="Livro antigo", slug="livro-antigo")
            article = Article.objects.create(book=book, slug="artigo-antigo", title="Artigo antigo", body={"type": "doc"})
            revision = Revision.objects.create(article=article, title="Artigo publicado", summary="", body={"type": "doc"}, book_name=book.name, search_text="artigo publicado")
            article.published_revision = revision
            article.save(update_fields=["published_revision"])
            executor = MigrationExecutor(connection)
            executor.migrate([self.migrate_to])
            new_apps = executor.loader.project_state([self.migrate_to]).apps
            updated_article = new_apps.get_model("wiki", "WikiArticle").objects.get(pk=article.pk)
            updated_revision = new_apps.get_model("wiki", "WikiRevision").objects.get(pk=revision.pk)
            self.assertIsNone(updated_article.chapter_id)
            self.assertEqual(updated_article.published_revision_id, revision.pk)
            self.assertEqual(updated_revision.chapter_name, "")
            self.assertIsNone(updated_revision.chapter_position)
            self.assertEqual(updated_revision.article_position, 0)
            self.assertEqual(updated_revision.search_text, "artigo publicado")
        finally:
            executor = MigrationExecutor(connection)
            executor.migrate(executor.loader.graph.leaf_nodes())


class WikiBookIdentityMigrationTests(TransactionTestCase):
    def test_legacy_identity_is_not_inferred_from_a_changed_draft(self):
        old_target = ("wiki", "0005_wikirevision_article_position_and_more")
        new_target = ("wiki", "0006_wikirevision_book_identity_wikirevision_book_slug")
        executor = MigrationExecutor(connection)
        try:
            executor.migrate([old_target])
            old_apps = executor.loader.project_state([old_target]).apps
            Book = old_apps.get_model("wiki", "WikiBook")
            Article = old_apps.get_model("wiki", "WikiArticle")
            Revision = old_apps.get_model("wiki", "WikiRevision")
            published_book = Book.objects.create(name="Nome igual", slug="livro-publicado")
            draft_book = Book.objects.create(name="Nome igual", slug="livro-privado")
            article = Article.objects.create(book=published_book, slug="artigo", title="Artigo", body={"type": "doc"})
            revision = Revision.objects.create(article=article, title="Publicado", summary="", body={"type": "doc"}, book_name=published_book.name)
            article.book = draft_book
            article.published_revision = revision
            article.save(update_fields=["book", "published_revision"])
            executor = MigrationExecutor(connection)
            executor.migrate([new_target])
            new_apps = executor.loader.project_state([new_target]).apps
            restored = new_apps.get_model("wiki", "WikiRevision").objects.get(pk=revision.pk)
            self.assertIsNone(restored.book_identity)
            self.assertEqual(restored.book_slug, "")
            self.assertEqual(restored.book_name, "Nome igual")
        finally:
            executor = MigrationExecutor(connection)
            executor.migrate(executor.loader.graph.leaf_nodes())


class WikiArchiveMigrationTests(TransactionTestCase):
    def test_existing_publication_remains_active_after_migration(self):
        old_target = ("wiki", "0006_wikirevision_book_identity_wikirevision_book_slug")
        new_target = ("wiki", "0007_wikiarticle_archived_at")
        executor = MigrationExecutor(connection)
        try:
            executor.migrate([old_target])
            old_apps = executor.loader.project_state([old_target]).apps
            Book = old_apps.get_model("wiki", "WikiBook")
            Article = old_apps.get_model("wiki", "WikiArticle")
            Revision = old_apps.get_model("wiki", "WikiRevision")
            book = Book.objects.create(name="Livro", slug="livro")
            article = Article.objects.create(book=book, slug="artigo", title="Artigo", body={"type": "doc"})
            revision = Revision.objects.create(article=article, title="Publicado", summary="", body={"type": "doc"}, book_name=book.name, book_identity=book.id, book_slug=book.slug)
            article.published_revision = revision
            article.save(update_fields=["published_revision"])
            executor = MigrationExecutor(connection)
            executor.migrate([new_target])
            new_apps = executor.loader.project_state([new_target]).apps
            restored = new_apps.get_model("wiki", "WikiArticle").objects.get(pk=article.pk)
            self.assertIsNone(restored.archived_at)
            self.assertEqual(restored.published_revision_id, revision.pk)
        finally:
            executor = MigrationExecutor(connection)
            executor.migrate(executor.loader.graph.leaf_nodes())
