"""Public provider webhooks handled by the shared integration layer."""
import json

from django.http import HttpResponse
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.response import Response

from . import operations, webhooks
from .providers.meta_whatsapp import MetaCloudWhatsAppProvider
from .registry import resolve
from .results import ConfigurationError, Status


def _meta_provider():
    try:
        configuration = resolve("messaging", channel="whatsapp")
    except ConfigurationError:
        return None
    return MetaCloudWhatsAppProvider(configuration) if configuration.provider == MetaCloudWhatsAppProvider.code else None


def _apply_to_delivery(reference, status, reason):
    """Reflect a Meta confirmation on the notification delivery that produced the message."""
    from apps.notifications.models import NotificationDelivery

    from .models import IntegrationOperation

    ids = IntegrationOperation.objects.filter(
        provider=MetaCloudWhatsAppProvider.code, external_reference=reference, source_type="notifications.notificationdelivery",
    ).values_list("source_id", flat=True)
    deliveries = NotificationDelivery.objects.filter(pk__in=list(ids))
    if status == Status.DELIVERED:
        deliveries.filter(delivered_at__isnull=True).update(delivered_at=timezone.now(), updated_at=timezone.now())
    elif status == Status.FAILED:
        deliveries.exclude(status="failed").update(status="failed", last_error=f"A Meta informou falha na entrega ({reason or 'sem código'}).", updated_at=timezone.now())


@api_view(["GET", "POST"])
@authentication_classes([])
@permission_classes([])
@throttle_classes([])
def meta_whatsapp_webhook(request):
    provider = _meta_provider()
    if provider is None:
        return Response(status=404)
    if request.method == "GET":
        challenge = provider.verify_challenge(request.query_params)
        return HttpResponse(challenge, content_type="text/plain") if challenge is not None else Response(status=403)
    if not provider.valid_signature(request.body, request.headers.get("X-Hub-Signature-256", "")):
        return Response(status=403)
    try:
        payload = json.loads(request.body or b"{}")
    except json.JSONDecodeError:
        return Response(status=400)
    for item in provider.parse_status_event(payload):
        event, first = webhooks.receive(
            purpose="messaging", provider=provider.code, event_id=item["event_id"], event_type=item["event_type"],
            external_reference=item["external_reference"], occurred_at=item["occurred_at"],
        )
        if not first:
            continue
        if webhooks.is_stale(provider=provider.code, external_reference=item["external_reference"], occurred_at=item["occurred_at"]):
            webhooks.finish(event, "ignored", "Evento anterior a outro já processado.")
            continue
        operations.confirm(provider=provider.code, external_reference=item["external_reference"], status=item["status"], reason=item["reason"])
        _apply_to_delivery(item["external_reference"], item["status"], item["reason"])
        webhooks.finish(event, "processed")
    # Meta retries on non-2xx: acknowledge after recording.
    return Response(status=200)
