from .base import *  # noqa: F401, F403

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
# A saved SMTP integration (/platform) takes over; otherwise this backend is used.
INTEGRATIONS_FALLBACK_EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
EMAIL_BACKEND = "apps.integrations.mail_backend.IntegrationEmailBackend"
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True
AI_QUEUE_ENABLED = True
DEFAULT_FILE_STORAGE = "django.core.files.storage.InMemoryStorage"

# Test project update command simulation
UPDATE_PROJECT_COMMAND = "true"
