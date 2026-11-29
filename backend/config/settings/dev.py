from .base import *  # noqa: F401, F403

DEBUG = True
ALLOWED_HOSTS = ["*"]

# Django Debug Toolbar (optional, install separately)
INSTALLED_APPS += ["django_extensions"]  # noqa: F405

# Faster password hashing in tests/dev
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

CSRF_TRUSTED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://*.ngrok-free.dev",
]

# Allow all CORS in dev
CORS_ALLOW_ALL_ORIGINS = True

# E-mail output to console
# A saved SMTP integration (/platform) takes over; otherwise this backend is used.
INTEGRATIONS_FALLBACK_EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
EMAIL_BACKEND = "apps.integrations.mail_backend.IntegrationEmailBackend"

# Disable caching in dev
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.dummy.DummyCache",
    }
}

# Dev-friendly project update command simulation
UPDATE_PROJECT_COMMAND = env("UPDATE_PROJECT_COMMAND", default="echo 'Simulating project update'")
