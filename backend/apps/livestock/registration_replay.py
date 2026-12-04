"""Replay only the livestock registration operations that opt into this contract."""
from hashlib import sha256
import json

from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response

from apps.billing.segments import user_segments
from .models import RegistrationReceipt


class RegistrationConflict(APIException):
    status_code = 409
    default_detail = "Esta identificação pertence a outro cadastro. Confira os registros antes de reenviar."


def register_once(request, operation, create):
    value = request.headers.get("Idempotency-Key")
    if value is None:
        return create()
    key = serializers.UUIDField().run_validation(value)
    user = request.user
    if not user.organization_id:
        raise PermissionDenied()
    fingerprint = sha256(json.dumps({
        "operation": operation,
        "role": user.role,
        "segments": sorted(user_segments(user)),
        "query": sorted(request.query_params.lists()),
        "payload": request.data,
    }, sort_keys=True, default=str).encode()).hexdigest()
    with transaction.atomic():
        row, created = RegistrationReceipt.objects.get_or_create(
            organization_id=user.organization_id, recorded_by_id=user.pk, request_key=key,
            defaults={"fingerprint": fingerprint},
        )
        if not created:
            if row.fingerprint != fingerprint:
                raise RegistrationConflict()
            return Response(row.result, status=201, headers={"Idempotency-Key": str(key), "Idempotency-Replayed": "true"})
        response = create()
        if response.status_code != 201:
            transaction.set_rollback(True)
            return response
        row.result = json.loads(JSONRenderer().render(response.data))
        row.save(update_fields=["result"])
        response["Idempotency-Key"] = str(key)
        return response
