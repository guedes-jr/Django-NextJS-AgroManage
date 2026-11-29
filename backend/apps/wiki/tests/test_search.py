from importlib import import_module
from types import SimpleNamespace

from django.test import SimpleTestCase

from apps.wiki.search import normalize_search_text, revision_search_text


class WikiSearchTests(SimpleTestCase):
    def test_backfill_and_new_publications_use_same_representation(self):
        revision = SimpleNamespace(title="Informações", summary="Resumo", book_name="Gestão", body={"type": "doc", "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": "Faz"}, {"type": "text", "text": "enda"}]},
            {"type": "wikiImage", "attrs": {"alt": "Caixa d'água"}},
            {"type": "wikiVideo", "attrs": {"title": "Vídeo básico"}},
        ]})
        expected = revision_search_text(revision.title, revision.summary, revision.book_name, revision.body)
        migration = import_module("apps.wiki.migrations.0004_backfill_revision_search")
        self.assertEqual(migration.build_search_text(revision), expected)
        self.assertIn("fazenda", expected)
        self.assertIn("caixa d'agua", expected)
        self.assertIn("video basico", expected)
        self.assertEqual(normalize_search_text(" GESTÃO  DE ÁGUA "), "gestao de agua")
