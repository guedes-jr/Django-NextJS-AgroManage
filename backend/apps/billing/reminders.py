"""E-mail reminder of open plan invoices a few days before the due date."""
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .models import DiscountKind, Invoice

MAX_DAYS = 30


def exempt(subscription):
    """Full exemption of the whole subscription (no reminder is sent)."""
    from .pricing import active_discounts

    return any(discount.kind == DiscountKind.EXEMPTION and not discount.segment_code for discount in active_discounts(subscription))


def reminder_text(invoice, methods):
    labels = {"pix": "Pix", "boleto": "boleto", "credit_card": "cartão de crédito"}
    balance = invoice.total - invoice.amount_paid
    amount = f"R$ {balance:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    link = f"{settings.FRONTEND_URL.rstrip('/')}/home/settings"
    lines = [
        f"A fatura {invoice.number} do Fazenda Mais vence em {invoice.due_date.strftime('%d/%m/%Y')}.",
        f"Valor: {amount}.",
        f"Formas de pagamento disponíveis: {', '.join(labels.get(method, method) for method in methods) or 'consulte a fatura'}.",
        f"Para pagar, acesse {link} → Assinatura e faturas.",
        "Se o pagamento já foi feito, desconsidere esta mensagem.",
    ]
    return f"Fatura {invoice.number} vence em {invoice.due_date.strftime('%d/%m/%Y')}", "\n\n".join(lines)


def send_invoice_reminders(today=None):
    from apps.accounts.models import User
    from apps.integrations import operations
    from apps.integrations.providers.smtp import provider
    from apps.integrations.results import OperationResult, Status
    from apps.notifications.policy import external_role_allowed

    from .gateways.registry import enabled_methods_for

    today = today or timezone.localdate()
    invoices = (
        Invoice.objects.filter(status=Invoice.Status.OPEN, due_date__gt=today, due_date__lte=today + timedelta(days=MAX_DAYS),
                               subscription__payment_reminder_enabled=True, organization__is_active=True, organization__recovery_isolated=False)
        .select_related("subscription", "organization")
    )
    sent = 0
    smtp = provider()
    for invoice in invoices:
        subscription = invoice.subscription
        days = subscription.payment_reminder_days
        if invoice.due_date != today + timedelta(days=days) or invoice.total - invoice.amount_paid <= 0 or exempt(subscription):
            continue
        subject, body = reminder_text(invoice, enabled_methods_for(invoice.organization))
        for admin in User.objects.filter(organization=invoice.organization, role="admin", is_active=True):
            recipient = admin.notification_contact("email") or admin.email
            if not recipient or not external_role_allowed(admin):
                continue

            def call(recipient=recipient):
                from django.core.mail import send_mail

                try:
                    send_mail(subject=subject, message=body, from_email=smtp.from_email, recipient_list=[recipient], fail_silently=False, connection=smtp.connection())
                except Exception as exc:  # noqa: BLE001 - translated to a standard outcome
                    raise smtp.translate(exc) from exc
                return OperationResult(Status.SENT)

            result = operations.run(
                idempotency_key=f"billing.invoice-reminder:{invoice.pk}:{invoice.due_date.isoformat()}:{days}:{admin.pk}",
                provider=smtp, operation="invoice_reminder", call=call, organization=invoice.organization, source=("billing.invoice", invoice.pk),
            )
            sent += int(result.ok)
    return sent
