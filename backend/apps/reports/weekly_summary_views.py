from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from common.permissions import IsTenantAccessAllowed

from .weekly_summary import compute


@api_view(["GET"])
@permission_classes([IsTenantAccessAllowed])
def weekly_summary(request):
    """Last complete week (Monday–Sunday) vs. the week before; ``?farm=<id>`` or all farms."""
    return Response(compute(request.user, request.query_params.get("farm") or None))
