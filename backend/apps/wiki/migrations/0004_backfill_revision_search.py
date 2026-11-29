import unicodedata

from django.db import migrations


def build_search_text(revision):
    parts = [revision.title, " ", revision.summary, " ", revision.book_name, " "]

    def visit(node):
        if not isinstance(node, dict):
            return
        kind = node.get("type")
        if kind == "text":
            if isinstance(node.get("text"), str):
                parts.append(node["text"])
            return
        parts.append(" ")
        attrs = node.get("attrs")
        if isinstance(attrs, dict):
            label = attrs.get("alt") if kind == "wikiImage" else attrs.get("title") if kind == "wikiVideo" else None
            if isinstance(label, str):
                parts.append(label)
        children = node.get("content")
        if isinstance(children, list):
            for child in children:
                visit(child)
        parts.append(" ")

    visit(revision.body)
    text = unicodedata.normalize("NFKD", "".join(parts).casefold())
    return " ".join("".join(c for c in text if not unicodedata.combining(c) and c != "\x00").split())


def backfill(apps, schema_editor):
    Revision = apps.get_model("wiki", "WikiRevision")
    database = schema_editor.connection.alias
    batch = []
    for revision in Revision.objects.using(database).only("id", "title", "summary", "book_name", "body").iterator(chunk_size=200):
        revision.search_text = build_search_text(revision)
        batch.append(revision)
        if len(batch) == 200:
            Revision.objects.using(database).bulk_update(batch, ["search_text"], batch_size=200)
            batch.clear()
    if batch:
        Revision.objects.using(database).bulk_update(batch, ["search_text"], batch_size=200)


class Migration(migrations.Migration):
    dependencies = [("wiki", "0003_wikirevision_search_text")]
    operations = [migrations.RunPython(backfill, migrations.RunPython.noop)]
