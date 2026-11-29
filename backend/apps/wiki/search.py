"""Build a searchable representation from a published wiki snapshot."""
import unicodedata


def normalize_search_text(value):
    decomposed = unicodedata.normalize("NFKD", value.casefold())
    return " ".join("".join(c for c in decomposed if not unicodedata.combining(c) and c != "\x00").split())


def revision_search_text(title, summary, book_name, body, chapter_name=""):
    parts = [title, " ", summary, " ", book_name, " ", chapter_name, " "]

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
            label = attrs.get("alt") if kind == "wikiImage" else attrs.get("title") if kind in ("wikiVideo", "wikiUploadedVideo") else None
            if isinstance(label, str):
                parts.append(label)
            if kind == "wikiImage" and isinstance(attrs.get("caption"), str):
                parts.extend((" ", attrs["caption"]))
        children = node.get("content")
        if isinstance(children, list):
            for child in children:
                visit(child)
        parts.append(" ")

    visit(body)
    return normalize_search_text("".join(parts))
