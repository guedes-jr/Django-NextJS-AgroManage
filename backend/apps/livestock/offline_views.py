"""Livestock endpoints the app may queue offline (common/replay.py)."""
from common.replay import ReplayableCreateMixin

from .views import HealthRecordViewSet


class OfflineHealthRecordViewSet(ReplayableCreateMixin, HealthRecordViewSet):
    """Exam or treatment ("Exame ou tratamento" quick action) recorded once per Idempotency-Key."""
