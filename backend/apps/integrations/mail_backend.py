"""E-mail backend used by every e-mail of the system (notifications and account e-mails).

With an SMTP integration saved in /platform it sends through it and applies its sender and
reply-to address; otherwise it delegates to ``INTEGRATIONS_FALLBACK_EMAIL_BACKEND``.
"""
from django.conf import settings
from django.core.mail import get_connection
from django.core.mail.backends.base import BaseEmailBackend

FALLBACK_DEFAULT = "django.core.mail.backends.smtp.EmailBackend"


class IntegrationEmailBackend(BaseEmailBackend):
    def __init__(self, fail_silently=False, **kwargs):
        super().__init__(fail_silently=fail_silently)
        self.options = kwargs

    def _delegate(self):
        from .providers.smtp import provider

        smtp = provider()
        if smtp.legacy:
            path = getattr(settings, "INTEGRATIONS_FALLBACK_EMAIL_BACKEND", FALLBACK_DEFAULT)
            if path.endswith("IntegrationEmailBackend"):
                path = FALLBACK_DEFAULT
            return smtp, get_connection(path, fail_silently=self.fail_silently, **self.options)
        backend = smtp.connection()
        backend.fail_silently = self.fail_silently
        return smtp, backend

    def send_messages(self, email_messages):
        if not email_messages:
            return 0
        smtp, backend = self._delegate()
        if not smtp.legacy:
            for message in email_messages:
                if not message.from_email or message.from_email == settings.DEFAULT_FROM_EMAIL:
                    message.from_email = smtp.from_email
                if not message.reply_to and smtp.reply_to:
                    message.reply_to = smtp.reply_to
        return backend.send_messages(email_messages)
