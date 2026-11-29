"""Private wiki uploads and publication-aware image delivery."""
import warnings
import struct

from django.http import FileResponse, HttpResponse, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from PIL import Image, UnidentifiedImageError
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from common.permissions import IsPlatformAdmin
from .models import WikiAsset

FORMATS = {"PNG": "image/png", "JPEG": "image/jpeg", "GIF": "image/gif", "WEBP": "image/webp"}
MAX_SIZE = 5 * 1024 * 1024
MAX_VIDEO_SIZE = 40 * 1024 * 1024


def video_type(upload):
    header = upload.read(32)
    upload.seek(0)
    if len(header) >= 12 and header[4:8] == b"ftyp" and header[8:12] not in (b"heic", b"heix", b"avif"):
        return "video/mp4"
    if header.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in header.lower():
        return "video/webm"
    return None


def image_response(asset, request):
    file = asset.file.open("rb")
    size = asset.file.size
    range_header = request.headers.get("Range", "") if asset.content_type.startswith("video/") else ""
    if range_header:
        import re
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header)
        if not match or not any(match.groups()):
            file.close()
            response = HttpResponse(status=416)
            response["Content-Range"] = f"bytes */{size}"
            return response
        start_text, end_text = match.groups()
        if start_text:
            start = int(start_text)
            end = min(int(end_text), size - 1) if end_text else size - 1
        else:
            start = max(0, size - int(end_text))
            end = size - 1
        if start >= size or end < start:
            file.close()
            response = HttpResponse(status=416)
            response["Content-Range"] = f"bytes */{size}"
            return response
        file.seek(start)
        remaining = end - start + 1
        def chunks():
            nonlocal remaining
            try:
                while remaining:
                    chunk = file.read(min(65536, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
                    yield chunk
            finally:
                file.close()
        response = StreamingHttpResponse(chunks(), status=206, content_type=asset.content_type)
        response._resource_closers.append(file.close)
        response["Content-Range"] = f"bytes {start}-{end}/{size}"
        response["Content-Length"] = str(end - start + 1)
    else:
        response = FileResponse(file, content_type=asset.content_type)
    if asset.content_type.startswith("video/"):
        response["Accept-Ranges"] = "bytes"
    response["X-Content-Type-Options"] = "nosniff"
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    response["Cache-Control"] = "private, no-store"
    return response


class UploadWikiAsset(APIView):
    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser]

    def post(self, request):
        upload = request.FILES.get("file")
        is_video = request.data.get("kind") == "video"
        if not upload or not 0 < upload.size <= (MAX_VIDEO_SIZE if is_video else MAX_SIZE):
            return Response({"detail": "Envie um vídeo de até 40 MB." if is_video else "Envie uma imagem de até 5 MB."}, status=status.HTTP_400_BAD_REQUEST)
        if is_video:
            content_type = video_type(upload)
            if not content_type:
                return Response({"detail": "Vídeo inválido. Use MP4 ou WebM."}, status=status.HTTP_400_BAD_REQUEST)
        else:
            content_type = None
        if not is_video:
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("error", Image.DecompressionBombWarning)
                    with Image.open(upload) as image:
                        content_type = FORMATS.get(image.format)
                        width, height = image.size
                        frames = getattr(image, "n_frames", 1)
                        if not content_type or width < 1 or height < 1 or width * height > 16_000_000 or frames > 200 or width * height * frames > 100_000_000:
                            raise ValueError("invalid dimensions or format")
                        image.verify()
            except (UnidentifiedImageError, OSError, ValueError, SyntaxError, EOFError, struct.error, Image.DecompressionBombError, Image.DecompressionBombWarning):
                return Response({"detail": "Imagem inválida ou acima dos limites permitidos. Use PNG, JPEG, GIF ou WebP."}, status=status.HTTP_400_BAD_REQUEST)
        upload.seek(0)
        asset = WikiAsset(content_type=content_type, uploaded_by=request.user)
        try:
            asset.file.save("image", upload, save=False)
            asset.save()
        except Exception:
            if asset.file.name:
                asset.file.delete(save=False)
            raise
        return Response({"id": str(asset.id)}, status=status.HTTP_201_CREATED)


class PrivateWikiAsset(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request, pk):
        return image_response(get_object_or_404(WikiAsset, pk=pk), request)


class PublicWikiAsset(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, pk):
        asset = get_object_or_404(WikiAsset.objects.filter(revisions__published_for__isnull=False, revisions__published_for__archived_at__isnull=True).distinct(), pk=pk)
        return image_response(asset, request)
