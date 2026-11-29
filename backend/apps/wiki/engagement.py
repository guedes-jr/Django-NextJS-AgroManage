"""Signed-in interaction with public documentation: favorites, ratings, emoji reactions and comments,
plus the moderation views of /platform/wiki. Reading the summary is public; acting requires login."""
from datetime import timedelta

from django.db import transaction
from django.db.models import Avg, Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.platform_admin.services import record_platform_action
from common.permissions import IsPlatformAdmin, IsPlatformStaff

from .models import WikiArticle, WikiComment, WikiFavorite, WikiRating, WikiReaction

EMOJIS = [{"code": code, "emoji": label} for code, label in WikiReaction.Emoji.choices]
COMMENT_PAGE = 50


def _published(slug):
    return get_object_or_404(WikiArticle.objects.select_related("published_revision"), slug=slug, published_revision__isnull=False, archived_at__isnull=True)


def _author(user):
    name = (getattr(user, "full_name", "") or "").strip()
    return name.split()[0] if name else "Usuário"


def summary(article, user=None):
    signed = bool(user and user.is_authenticated)
    rating = article.ratings.aggregate(avg=Avg("score"), count=Count("id"))
    counts = dict(article.reactions.values_list("emoji").annotate(total=Count("id")))
    comments = list(article.comments.filter(status=WikiComment.Status.VISIBLE).select_related("user")[:COMMENT_PAGE])
    return {
        "signed_in": signed,
        "user": {"name": getattr(user, "full_name", "") or getattr(user, "email", "")} if signed else None,
        "rating": {"average": round(rating["avg"], 1) if rating["avg"] else None, "count": rating["count"],
                   "mine": article.ratings.filter(user=user).values_list("score", flat=True).first() if signed else None},
        "reactions": [{**item, "count": counts.get(item["code"], 0)} for item in EMOJIS],
        "my_reactions": list(article.reactions.filter(user=user).values_list("emoji", flat=True)) if signed else [],
        "favorite": article.favorites.filter(user=user).exists() if signed else False,
        "comments": [{"id": str(row.pk), "author": _author(row.user), "body": row.body, "created_at": row.created_at, "mine": signed and row.user_id == user.pk} for row in comments],
        "comments_count": article.comments.filter(status=WikiComment.Status.VISIBLE).count(),
    }


@api_view(["GET"])
@permission_classes([AllowAny])
def engagement(request, slug):
    return Response(summary(_published(slug), request.user))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def rate(request, slug):
    article = _published(slug)
    try:
        score = int(request.data.get("score"))
    except (TypeError, ValueError):
        score = 0
    if not 1 <= score <= 5:
        raise ValidationError({"score": "Escolha uma nota de 1 a 5."})
    WikiRating.objects.update_or_create(user=request.user, article=article, defaults={"score": score})
    return Response(summary(article, request.user))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def react(request, slug):
    """Toggles one emoji reaction of the user on the article."""
    article = _published(slug)
    code = request.data.get("emoji")
    if code not in WikiReaction.Emoji.values:
        raise ValidationError({"emoji": "Reação inválida."})
    with transaction.atomic():
        deleted, _ = WikiReaction.objects.filter(user=request.user, article=article, emoji=code).delete()
        if not deleted:
            WikiReaction.objects.create(user=request.user, article=article, emoji=code)
    return Response(summary(article, request.user))


@api_view(["POST", "DELETE"])
@permission_classes([IsAuthenticated])
def favorite(request, slug):
    article = _published(slug)
    if request.method == "DELETE":
        WikiFavorite.objects.filter(user=request.user, article=article).delete()
    else:
        WikiFavorite.objects.get_or_create(user=request.user, article=article)
    return Response(summary(article, request.user))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def comment(request, slug):
    article = _published(slug)
    body = str(request.data.get("body") or "").strip()
    if len(body) < 2:
        raise ValidationError({"body": "Escreva o comentário."})
    if len(body) > 1000:
        raise ValidationError({"body": "Use até 1000 caracteres."})
    recent = WikiComment.objects.filter(user=request.user, created_at__gte=timezone.now() - timedelta(minutes=1)).count()
    if recent >= 5:
        raise ValidationError({"body": "Muitos comentários em sequência. Aguarde um minuto."})
    WikiComment.objects.create(article=article, user=request.user, body=body)
    return Response(summary(article, request.user), status=status.HTTP_201_CREATED)


@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def delete_comment(request, comment_id):
    row = get_object_or_404(WikiComment, pk=comment_id, user=request.user)
    article = row.article
    row.delete()
    return Response(summary(article, request.user))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_favorites(request):
    rows = (WikiFavorite.objects.filter(user=request.user, article__published_revision__isnull=False, article__archived_at__isnull=True)
            .select_related("article__published_revision"))
    return Response([{"slug": row.article.slug, "title": row.article.published_revision.title, "summary": row.article.published_revision.summary,
                      "book_name": row.article.published_revision.book_name, "saved_at": row.created_at} for row in rows])


# --- /platform/wiki management -------------------------------------------------------------

@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def platform_engagement(request):
    """Per article: reads, favorites, average rating, reactions and comments (visible / hidden)."""
    rows = (WikiArticle.objects.filter(published_revision__isnull=False).select_related("published_revision")
            .annotate(favorites_count=Count("favorites", distinct=True), ratings_count=Count("ratings", distinct=True), rating_avg=Avg("ratings__score"),
                      reactions_count=Count("reactions", distinct=True),
                      comments_visible=Count("comments", filter=Q(comments__status=WikiComment.Status.VISIBLE), distinct=True),
                      comments_hidden=Count("comments", filter=Q(comments__status=WikiComment.Status.HIDDEN), distinct=True))
            .order_by("-view_count", "slug"))
    reactions = {}
    for article_id, code, total in WikiReaction.objects.values_list("article_id", "emoji").annotate(total=Count("id")):
        reactions.setdefault(str(article_id), {})[code] = total
    return Response({"emojis": EMOJIS, "results": [{
        "slug": row.slug, "title": row.published_revision.title, "book_name": row.published_revision.book_name, "views": row.view_count,
        "favorites": row.favorites_count, "ratings": row.ratings_count, "rating_avg": round(row.rating_avg, 1) if row.rating_avg else None,
        "reactions": reactions.get(str(row.pk), {}), "comments_visible": row.comments_visible, "comments_hidden": row.comments_hidden,
    } for row in rows]})


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def platform_comments(request):
    rows = WikiComment.objects.select_related("article", "user", "user__organization").order_by("-created_at")
    state = request.query_params.get("status")
    if state in WikiComment.Status.values:
        rows = rows.filter(status=state)
    if request.query_params.get("article"):
        rows = rows.filter(article__slug=request.query_params["article"])
    return Response([{"id": str(row.pk), "article": {"slug": row.article.slug, "title": row.article.title}, "author": row.user.full_name or row.user.email,
                      "organization": row.user.organization.name if row.user.organization_id else None, "body": row.body, "status": row.status,
                      "created_at": row.created_at, "moderation_reason": row.moderation_reason} for row in rows[:200]])


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def platform_moderate_comment(request, comment_id):
    row = get_object_or_404(WikiComment, pk=comment_id)
    action = request.data.get("action")
    if action == "delete":
        record_platform_action(request=request, action="wiki.comment.deleted", object_type="WikiComment", object_id=row.pk, description=f"Comentário removido em {row.article.slug}.")
        row.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    if action not in ("hide", "show"):
        raise ValidationError({"action": "Use hide, show ou delete."})
    row.status = WikiComment.Status.HIDDEN if action == "hide" else WikiComment.Status.VISIBLE
    row.moderated_by, row.moderated_at, row.moderation_reason = request.user, timezone.now(), str(request.data.get("reason") or "")[:300]
    row.save(update_fields=["status", "moderated_by", "moderated_at", "moderation_reason", "updated_at"])
    record_platform_action(request=request, action=f"wiki.comment.{action}", object_type="WikiComment", object_id=row.pk, description=f"Comentário em {row.article.slug}.")
    return Response({"id": str(row.pk), "status": row.status})
