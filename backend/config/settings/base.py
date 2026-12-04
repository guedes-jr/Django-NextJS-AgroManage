"""
Django settings base for AgroManage.
Split by environment: base → dev/prod/test.
"""

from datetime import timedelta
from pathlib import Path
from celery.schedules import crontab
from corsheaders.defaults import default_headers as cors_default_headers
import environ

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env(
    DEBUG=(bool, False),
    ALLOWED_HOSTS=(list, ["*"]),
)

# Read .env file if present
environ.Env.read_env(BASE_DIR / ".env")

# ---------------------------------------------------------------------------
# Core
# ---------------------------------------------------------------------------
SECRET_KEY = env("DJANGO_SECRET_KEY", default="change-me-in-production")
DEBUG = env("DEBUG")
ALLOWED_HOSTS = env("ALLOWED_HOSTS")

# ---------------------------------------------------------------------------
# Applications
# ---------------------------------------------------------------------------
DJANGO_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
]

THIRD_PARTY_APPS = [
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
    "drf_spectacular",
    "celery",
]

LOCAL_APPS = [
    "apps.accounts",
    "apps.organizations",
    "apps.farms",
    "apps.livestock",
    "apps.crops",
    "apps.inventory",
    "apps.finance",
    "apps.reports",
    "apps.tasks",
    "apps.veterinary",
    "apps.audit",
    "apps.notifications",
    "apps.platform_admin",
    "apps.billing",
    "apps.affiliates",
    "apps.ai_assistant",
    "apps.integrations",
    "apps.backups",
    "apps.wiki",
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

# ---------------------------------------------------------------------------
# Middleware
# ---------------------------------------------------------------------------
MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "apps.platform_admin.adoption_middleware.CustomerActivityMiddleware",
]
APPEND_SLASH = True

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env("DB_NAME", default="agromanage_db"),
        "USER": env("DB_USER", default="agromanage_user"),
        "PASSWORD": env("DB_PASSWORD", default="agromanage_pass"),
        "HOST": env("DB_HOST", default="127.0.0.1"),
        "PORT": env("DB_PORT", default="5432"),
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
AUTH_USER_MODEL = "accounts.User"
GOOGLE_OAUTH_CLIENT_ID = env("GOOGLE_OAUTH_CLIENT_ID", default="")

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"
    },
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# ---------------------------------------------------------------------------
# Internationalization
# ---------------------------------------------------------------------------
LANGUAGE_CODE = "pt-br"
LANGUAGES = [("pt-br", "Português (Brasil)"), ("en", "English"), ("es", "Español"), ("pt-pt", "Português (Portugal)")]
LOCALE_PATHS = [BASE_DIR / "locale"]
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True

# ---------------------------------------------------------------------------
# Static & Media
# ---------------------------------------------------------------------------
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
ORGANIZATION_RECOVERY_MAX_BYTES = env.int("ORGANIZATION_RECOVERY_MAX_BYTES", default=256 * 1024**2)
ORGANIZATION_RECOVERY_MAX_ROWS = env.int("ORGANIZATION_RECOVERY_MAX_ROWS", default=100000)
ORGANIZATION_EXPORT_ROOT = env("ORGANIZATION_EXPORT_ROOT", default=str(BASE_DIR / "private_exports"))
# External backups (plan section 15): master keys only in the environment ("v1:<base64 32 bytes>,v2:...").
BACKUP_ENCRYPTION_KEYS = env("BACKUP_ENCRYPTION_KEYS", default="")
BACKUP_ACTIVE_KEY_VERSION = env("BACKUP_ACTIVE_KEY_VERSION", default="")
BACKUP_DEFAULT_RETENTION = env.int("BACKUP_DEFAULT_RETENTION", default=30)
BACKUP_QUEUE = env("BACKUP_QUEUE", default="backups")
ORGANIZATION_EXPORT_RETENTION_DAYS = env.int("ORGANIZATION_EXPORT_RETENTION_DAYS", default=7)
ORGANIZATION_EXPORT_MAX_BYTES = env.int("ORGANIZATION_EXPORT_MAX_BYTES", default=5 * 1024 ** 3)
ORGANIZATION_EXPORT_MAX_ROWS = env.int("ORGANIZATION_EXPORT_MAX_ROWS", default=1000000)

SUPPORT_ATTACHMENT_ROOT = env("SUPPORT_ATTACHMENT_ROOT", default=str(BASE_DIR / "private_support"))

DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="noreply@agromanage.com")
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:3000")
# Public base of the API for gateway notifications (same domain as the site behind Nginx by default).
BILLING_WEBHOOK_BASE_URL = env("BILLING_WEBHOOK_BASE_URL", default="")
ORGANIZATION_INVITATION_HOURS = env.int("ORGANIZATION_INVITATION_HOURS", default=24)
EMAIL_TIMEOUT = env.int("EMAIL_TIMEOUT", default=10)
INTEGRATIONS_FALLBACK_EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
EMAIL_BACKEND = "apps.integrations.mail_backend.IntegrationEmailBackend"
DEMO_REQUEST_NOTIFICATION_EMAILS = env.list(
    "DEMO_REQUEST_NOTIFICATION_EMAILS",
    default=["contato@agromanage.com"],
)

# ---------------------------------------------------------------------------
# Provedores / Assistente Rural IA (segredos apenas no backend)
# ---------------------------------------------------------------------------
AI_DEFAULT_PROVIDER = env("AI_DEFAULT_PROVIDER", default="opencode_zen")
AI_ALLOW_PAID_FALLBACK = env.bool("AI_ALLOW_PAID_FALLBACK", default=False)
# Time budget per question, below Nginx's proxy_read_timeout (60 s) and Gunicorn's --timeout (120 s):
# split among the model attempts; an attempt that would start with less than AI_MIN_ATTEMPT_SECONDS left is skipped.
AI_TOTAL_TIMEOUT_SECONDS = env.int("AI_TOTAL_TIMEOUT_SECONDS", default=40)
AI_MIN_ATTEMPT_SECONDS = env.int("AI_MIN_ATTEMPT_SECONDS", default=5)
AI_MAX_MODEL_ATTEMPTS = env.int("AI_MAX_MODEL_ATTEMPTS", default=3)
# Generation on a dedicated Celery queue (clients send {"async": true} and poll the message).
# Off by default: turn on (AI_QUEUE_ENABLED=true) only with the agromanage-celery-ai worker running.
AI_QUEUE_ENABLED = env.bool("AI_QUEUE_ENABLED", default=False)
AI_QUEUE = env("AI_QUEUE", default="ai")
OPENAI_API_KEY = env("OPENAI_API_KEY", default="")
OPENAI_AI_MODEL = env("OPENAI_AI_MODEL", default="gpt-5.6-terra")
OPENAI_AI_MAX_OUTPUT_TOKENS = env.int("OPENAI_AI_MAX_OUTPUT_TOKENS", default=1200)
OPENAI_AI_TIMEOUT_SECONDS = env.int("OPENAI_AI_TIMEOUT_SECONDS", default=45)
OPENAI_AI_STORE_RESPONSES = env.bool("OPENAI_AI_STORE_RESPONSES", default=False)
OPENCODE_ZEN_API_KEY = env("OPENCODE_ZEN_API_KEY", default="")
OPENCODE_ZEN_BASE_URL = env("OPENCODE_ZEN_BASE_URL", default="https://opencode.ai/zen/v1")
OPENCODE_ZEN_MODEL = env("OPENCODE_ZEN_MODEL", default="mimo-v2.5-free")
OPENCODE_ZEN_MAX_OUTPUT_TOKENS = env.int("OPENCODE_ZEN_MAX_OUTPUT_TOKENS", default=1200)
OPENCODE_ZEN_TIMEOUT_SECONDS = env.int("OPENCODE_ZEN_TIMEOUT_SECONDS", default=45)
OPENROUTER_API_KEY = env("OPENROUTER_API_KEY", default="")
OPENROUTER_BASE_URL = env("OPENROUTER_BASE_URL", default="https://openrouter.ai/api/v1")
OPENROUTER_MODEL = env("OPENROUTER_MODEL", default="openrouter/free")
OPENROUTER_MAX_OUTPUT_TOKENS = env.int("OPENROUTER_MAX_OUTPUT_TOKENS", default=1200)
OPENROUTER_TIMEOUT_SECONDS = env.int("OPENROUTER_TIMEOUT_SECONDS", default=45)

# ---------------------------------------------------------------------------
# Django REST Framework
# ---------------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "common.authentication.ActiveOrganizationJWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_PAGINATION_CLASS": "common.pagination.StandardResultsPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "common.exceptions.custom_exception_handler",
    "DEFAULT_THROTTLE_RATES": {
        "account_security": "20/min",
        "invoice_payment": "30/hour",
        "saved_cards": "30/hour",
        "affiliate_tracking": env("AFFILIATE_TRACKING_RATE", default="60/min"),
        "subscription_quote": env("SUBSCRIPTION_QUOTE_RATE", default="20/hour"),
        "onboarding_preview": env("ONBOARDING_PREVIEW_RATE", default="120/hour"),
    },
}

AFFILIATE_ATTRIBUTION_MAX_AGE_SECONDS = env.int(
    "AFFILIATE_ATTRIBUTION_MAX_AGE_SECONDS",
    default=60 * 60 * 24 * 30,
)

# ---------------------------------------------------------------------------
# JWT
# ---------------------------------------------------------------------------
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=2),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
CORS_ALLOW_HEADERS = (*cors_default_headers, "idempotency-key")
CORS_EXPOSE_HEADERS = ["Idempotency-Key"]
CORS_ALLOWED_ORIGINS = env.list(
    "CORS_ALLOWED_ORIGINS",
    default=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
)
CORS_ALLOW_CREDENTIALS = True

# ---------------------------------------------------------------------------
# Celery
# ---------------------------------------------------------------------------
CELERY_BROKER_URL = env("CELERY_BROKER_URL", default=env("REDIS_URL", default="redis://localhost:6379/0"))
CELERY_RESULT_BACKEND = env("CELERY_RESULT_BACKEND", default=CELERY_BROKER_URL)
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_WORKER_PREFETCH_MULTIPLIER = env.int("CELERY_WORKER_PREFETCH_MULTIPLIER", default=1)
CELERY_WORKER_MAX_TASKS_PER_CHILD = env.int("CELERY_WORKER_MAX_TASKS_PER_CHILD", default=100)
CELERY_WORKER_MAX_MEMORY_PER_CHILD = env.int("CELERY_WORKER_MAX_MEMORY_PER_CHILD", default=524288)
CELERY_RESULT_EXPIRES = env.int("CELERY_RESULT_EXPIRES", default=86400)
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_TIMEZONE = TIME_ZONE
WEB_PUSH_VAPID_PUBLIC_KEY = env("WEB_PUSH_VAPID_PUBLIC_KEY", default="")
WEB_PUSH_VAPID_PRIVATE_KEY = env("WEB_PUSH_VAPID_PRIVATE_KEY", default="")
WEB_PUSH_VAPID_SUBJECT = env("WEB_PUSH_VAPID_SUBJECT", default="mailto:contato@agromanage.com")
WPP_CONNECT_URL = env("WPP_CONNECT_URL", default="")
WPP_CONNECT_TOKEN = env("WPP_CONNECT_TOKEN", default="")
WPP_CONNECT_SECRET = env("WPP_CONNECT_SECRET", default="")
WPP_CONNECT_SESSION = env("WPP_CONNECT_SESSION", default="agromanage")
WPP_CONNECT_TIMEOUT_SECONDS = env.int("WPP_CONNECT_TIMEOUT_SECONDS", default=15)
WPP_CONNECT_RECOVERY_ENABLED = env.bool("WPP_CONNECT_RECOVERY_ENABLED", default=False)
# Expo push: required only when enhanced push security is enabled in the Expo project.
EXPO_PUSH_ACCESS_TOKEN = env("EXPO_PUSH_ACCESS_TOKEN", default="")
# Environment whose integration configurations are active (sandbox in homologation servers).
INTEGRATIONS_ENVIRONMENT = env("INTEGRATIONS_ENVIRONMENT", default="production")
TELEGRAM_BOT_USERNAME = env("TELEGRAM_BOT_USERNAME", default="")
TELEGRAM_BOT_TOKEN = env("TELEGRAM_BOT_TOKEN", default="")
TELEGRAM_DELIVERY_ENABLED = env.bool("TELEGRAM_DELIVERY_ENABLED", default=False)
TELEGRAM_PILOT_ORGANIZATIONS = env.list("TELEGRAM_PILOT_ORGANIZATIONS", default=[])
TELEGRAM_WEBHOOK_SECRET = env("TELEGRAM_WEBHOOK_SECRET", default="")
AI_MODEL_SYNC_DAY_OF_WEEK = env("AI_MODEL_SYNC_DAY_OF_WEEK", default="monday")
AI_MODEL_SYNC_HOUR = env.int("AI_MODEL_SYNC_HOUR", default=3)
AI_MODEL_SYNC_MINUTE = env.int("AI_MODEL_SYNC_MINUTE", default=0)
AI_MODEL_CATALOG_STALE_DAYS = env.int("AI_MODEL_CATALOG_STALE_DAYS", default=14)
# Recurring billing (apps/billing/recurring.py). Off until the platform decides the start date.
BILLING_AUTO_INVOICING_ENABLED = env.bool("BILLING_AUTO_INVOICING_ENABLED", default=False)
BILLING_INVOICE_LEAD_DAYS = env.int("BILLING_INVOICE_LEAD_DAYS", default=7)
BILLING_SUSPEND_AFTER_DAYS = env.int("BILLING_SUSPEND_AFTER_DAYS", default=15)
# First choice when the customer has no preference; must be enabled in the gateway.
BILLING_ASAAS_CARD_REGISTRATION_ENABLED = env.bool("BILLING_ASAAS_CARD_REGISTRATION_ENABLED", default=False)
BILLING_DEFAULT_PAYMENT_METHOD = env("BILLING_DEFAULT_PAYMENT_METHOD", default="")
# Meta Conversions API (apps/billing/meta_conversions.py): paid subscription invoices only. Off without both.
META_PIXEL_ID = env("META_PIXEL_ID", default="")
META_CONVERSIONS_TOKEN = env("META_CONVERSIONS_TOKEN", default="")
META_CONVERSIONS_TEST_EVENT_CODE = env("META_CONVERSIONS_TEST_EVENT_CODE", default="")
META_GRAPH_VERSION = env("META_GRAPH_VERSION", default="v21.0")

CELERY_BEAT_SCHEDULE = {
    "agenda-reminders": {"task": "apps.tasks.tasks.collect_agenda_reminders", "schedule": 60.0},
    "organization-recovery-maintenance": {"task": "apps.platform_admin.tasks.maintain_organization_recoveries", "schedule": 60.0},
    "organization-export-maintenance": {"task": "apps.platform_admin.tasks.maintain_organization_exports", "schedule": 60.0},
    "organization-batch-resume": {"task": "apps.platform_admin.tasks.resume_organization_batches", "schedule": 60.0},
    "organization-quota-snapshots": {"task": "apps.platform_admin.tasks.refresh_organization_quota_snapshots", "schedule": 3600.0},
    "organization-adoption": {"task": "apps.platform_admin.tasks.refresh_organization_adoption", "schedule": 3600.0},
    "billing-recurring-cycle": {"task": "apps.billing.tasks.run_recurring_billing", "schedule": crontab(minute=20, hour=6)},
    "billing-reconcile-payments": {"task": "apps.billing.tasks.reconcile_gateway_payments", "schedule": crontab(minute=40)},
    "billing-expire-quotes": {"task": "apps.billing.tasks.expire_subscription_quotes", "schedule": crontab(minute=5, hour=1)},
    "billing-invoice-reminders": {"task": "apps.billing.tasks.send_invoice_reminders", "schedule": crontab(minute=0, hour=8)},
    "organization-storage-reconciliation": {"task": "apps.billing.tasks.reconcile_organization_storage", "schedule": crontab(minute=15, hour=2)},
    "marketing-outbox": {"task": "apps.notifications.tasks.process_marketing_outbox", "schedule": 60.0},
    "notifications-daily-digest": {"task": "apps.notifications.tasks.send_daily_notifications_digest", "schedule": crontab(minute=0, hour=7)},
    "notifications-weekly-digest": {"task": "apps.notifications.tasks.send_weekly_notifications_digest", "schedule": crontab(minute=0, hour=7, day_of_week="monday")},
    "notifications-overdue-finance": {"task": "apps.notifications.tasks.check_overdue_transactions_notifications", "schedule": crontab(minute=10, hour=6)},
    "notifications-stock-levels": {"task": "apps.notifications.tasks.check_stock_levels_notifications", "schedule": crontab(minute=0, hour="*/6")},
    "notifications-operational-alerts": {"task": "apps.notifications.tasks.check_operational_notifications", "schedule": 120.0},
    "telegram-outbox": {"task": "apps.notifications.tasks.process_telegram_outbox", "schedule": 30.0},
    "push-receipts": {"task": "apps.notifications.tasks.collect_push_receipts", "schedule": 900.0},
    "push-devices-cleanup": {"task": "apps.notifications.tasks.cleanup_push_devices", "schedule": crontab(minute=45, hour=3)},
    "background-task-runs-retention": {"task": "apps.platform_admin.tasks.purge_background_task_runs", "schedule": crontab(minute=30, hour=3)},
    "whatsapp-outbox": {"task": "apps.notifications.tasks.process_whatsapp_outbox", "schedule": 30.0},
    "notifications-cleanup": {"task": "apps.notifications.tasks.cleanup_old_notifications", "schedule": crontab(minute=30, hour=3, day_of_week="sunday")},
    "integration-credential-expiry": {"task": "apps.integrations.tasks.remind_expiring_credentials", "schedule": crontab(minute=10, hour=8)},
    "backups-schedule": {"task": "apps.backups.tasks.schedule_backups", "schedule": crontab(minute="*/15")},
    "ai-operational-alerts": {"task": "apps.ai_assistant.tasks.send_ai_operational_alerts", "schedule": crontab(minute="*/15")},
    "sync-opencode-zen-models-weekly": {
        "task": "apps.ai_assistant.tasks.sync_opencode_zen_models_task",
        "schedule": crontab(
            minute=AI_MODEL_SYNC_MINUTE,
            hour=AI_MODEL_SYNC_HOUR,
            day_of_week=AI_MODEL_SYNC_DAY_OF_WEEK,
        ),
    },
    "sync-openrouter-models-weekly": {
        "task": "apps.ai_assistant.tasks.sync_openrouter_models_task",
        "schedule": crontab(
            minute=AI_MODEL_SYNC_MINUTE, hour=AI_MODEL_SYNC_HOUR,
            day_of_week=AI_MODEL_SYNC_DAY_OF_WEEK,
        ),
    },
}

# ---------------------------------------------------------------------------
# DRF Spectacular (OpenAPI)
# ---------------------------------------------------------------------------
SPECTACULAR_SETTINGS = {
    "TITLE": "Fazenda Mais API",
    "DESCRIPTION": "REST API for the Fazenda Mais platform — livestock, crops, inventory, finance.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {
            "format": "{levelname} {asctime} {module} {message}",
            "style": "{",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "verbose",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": "INFO",
    },
    "loggers": {
        "django": {
            "handlers": ["console"],
            "level": env("DJANGO_LOG_LEVEL", default="INFO"),
            "propagate": False,
        },
    },
}

# ---------------------------------------------------------------------------
# Project Update command
# ---------------------------------------------------------------------------
UPDATE_PROJECT_COMMAND = env("UPDATE_PROJECT_COMMAND", default="/var/www/agromanage/scripts/update_project.sh")
UPDATE_TIMEOUT_SECONDS = env("UPDATE_TIMEOUT_SECONDS", default="600")
DEPLOY_USER = env("DEPLOY_USER", default="deploy")
DEPLOY_PASSWORD = env("DEPLOY_PASSWORD", default="")

# Isolated developer sandbox. Disabled until the external container is validated.
SANDBOX_EXECUTOR_ENABLED = env.bool("SANDBOX_EXECUTOR_ENABLED", default=False)
SANDBOX_EXECUTOR_SOCKET = env("SANDBOX_EXECUTOR_SOCKET", default="/run/agromanage-sandbox/executor.sock")
SANDBOX_EXECUTOR_TOKEN = env("SANDBOX_EXECUTOR_TOKEN", default="")
SANDBOX_EXECUTOR_TIMEOUT = env.int("SANDBOX_EXECUTOR_TIMEOUT", default=7)
# Free trial (days) that starts when a self-service signup accepts the subscription terms.
BILLING_TRIAL_DAYS = env.int("BILLING_TRIAL_DAYS", default=7)
