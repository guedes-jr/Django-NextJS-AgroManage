"""Improvement requests (protocols) opened from the documentation footer.

Flow: Em análise → (aprovado) Em desenvolvimento → Feito, or Não aprovado. The author follows them in
the profile; /platform/wiki manages status with a note shown to the author.
"""
import re
from urllib.parse import urlparse

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from PIL import Image, UnidentifiedImageError
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.platform_admin.services import record_platform_action
from common.permissions import IsPlatformAdmin, IsPlatformStaff

from .media import FORMATS, MAX_SIZE
from .models import ImprovementAttachment, ImprovementRequest

MAX_IMAGES = 5
MAX_LINKS = 5
TRANSITIONS = {"analysis": {"development", "declined"}, "development": {"done", "analysis"}, "done": {"development"}, "declined": {"analysis"}}


def _protocol():
    year = timezone.localdate().year
    count = ImprovementRequest.objects.filter(protocol__startswith=f"MEL-{year}-").count() + 1
    return f"MEL-{year}-{count:05d}"


def _links(raw):
    values = raw if isinstance(raw, list) else [line for line in re.split(r"[\n,]+", str(raw or "")) if line.strip()]
    result = []
    for value in values[:MAX_LINKS + 1]:
        value = str(value).strip()
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username or parsed.password:
            raise ValidationError({"links": f"Link inválido: {value[:80]}"})
        result.append(value[:500])
    if len(result) > MAX_LINKS:
        raise ValidationError({"links": f"Informe até {MAX_LINKS} links."})
    return result


def _image(upload):
    if upload.size > MAX_SIZE:
        raise ValidationError({"images": "Cada imagem pode ter até 5 MB."})
    try:
        with Image.open(upload) as image:
            image.verify()
            kind = FORMATS.get(image.format)
    except (UnidentifiedImageError, OSError):
        kind = None
    upload.seek(0)
    if not kind:
        raise ValidationError({"images": "Envie imagens PNG, JPEG, GIF ou WEBP."})
    return kind


def describe(row, staff=False):
    data = {"id": str(row.pk), "protocol": row.protocol, "title": row.title, "description": row.description, "links": row.links, "page": row.page,
            "status": row.status, "status_display": row.get_status_display(), "status_note": row.status_note, "created_at": row.created_at,
            "status_changed_at": row.status_changed_at, "history": row.history,
            "attachments": [{"id": str(item.pk), "content_type": item.content_type} for item in row.attachments.all()]}
    if staff:
        data["author"] = row.user.full_name or row.user.email
        data["organization"] = row.organization.name if row.organization_id else None
    return data


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def improvements(request):
    if request.method == "GET":
        rows = ImprovementRequest.objects.filter(user=request.user).prefetch_related("attachments")
        return Response([describe(row) for row in rows[:100]])
    title = str(request.data.get("title") or "").strip()
    description = str(request.data.get("description") or "").strip()
    if len(title) < 5:
        raise ValidationError({"title": "Dê um título com pelo menos 5 caracteres."})
    if len(description) < 10:
        raise ValidationError({"description": "Descreva a melhoria com pelo menos 10 caracteres."})
    images = request.FILES.getlist("images")
    if len(images) > MAX_IMAGES:
        raise ValidationError({"images": f"Envie até {MAX_IMAGES} imagens."})
    kinds = [_image(upload) for upload in images]
    links = _links(request.data.getlist("links") if hasattr(request.data, "getlist") and len(request.data.getlist("links")) > 1 else request.data.get("links"))
    with transaction.atomic():
        row = ImprovementRequest.objects.create(protocol=_protocol(), user=request.user, organization_id=getattr(request.user, "organization_id", None),
                                                title=title[:160], description=description[:4000], links=links, page=str(request.data.get("page") or "")[:300],
                                                history=[{"status": "analysis", "at": timezone.now().isoformat(), "note": ""}])
        for upload, kind in zip(images, kinds):
            item = ImprovementAttachment(request=row, content_type=kind)
            item.file.save(upload.name or "imagem", upload, save=False)
            item.save()
    return Response(describe(row), status=status.HTTP_201_CREATED)


def _file(item):
    from django.http import FileResponse

    response = FileResponse(item.file.open("rb"), content_type=item.content_type)
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def improvement_attachment(request, attachment_id):
    item = get_object_or_404(ImprovementAttachment.objects.select_related("request"), pk=attachment_id)
    if item.request.user_id != request.user.pk and not IsPlatformStaff().has_permission(request, None):
        return Response(status=status.HTTP_404_NOT_FOUND)
    return _file(item)


@api_view(["GET"])
@permission_classes([IsPlatformStaff])
def platform_improvements(request):
    rows = ImprovementRequest.objects.select_related("user", "organization").prefetch_related("attachments")
    state = request.query_params.get("status")
    if state in ImprovementRequest.Status.values:
        rows = rows.filter(status=state)
    counts = {key: ImprovementRequest.objects.filter(status=key).count() for key in ImprovementRequest.Status.values}
    return Response({"counts": counts, "results": [describe(row, staff=True) for row in rows[:200]]})


@api_view(["PATCH"])
@permission_classes([IsPlatformAdmin])
def platform_improvement(request, request_id):
    row = get_object_or_404(ImprovementRequest, pk=request_id)
    target = request.data.get("status")
    if target not in TRANSITIONS.get(row.status, set()):
        raise ValidationError({"status": f"Não é possível passar de {row.get_status_display()} para esse status."})
    note = str(request.data.get("note") or "").strip()[:500]
    row.status, row.status_note, row.status_changed_at = target, note, timezone.now()
    row.history = [*row.history, {"status": target, "at": row.status_changed_at.isoformat(), "note": note}]
    row.save(update_fields=["status", "status_note", "status_changed_at", "history", "updated_at"])
    record_platform_action(request=request, action="wiki.improvement.status", object_type="ImprovementRequest", object_id=row.pk, description=f"{row.protocol}: {row.get_status_display()}")
    return Response(describe(row, staff=True))
