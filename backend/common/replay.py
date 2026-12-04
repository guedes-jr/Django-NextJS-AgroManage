"""Offline queue support for create endpoints (decision of 03/12/2026: every app routine works offline).

Requests carrying an ``Idempotency-Key`` header are recorded once per organization, user and key by
``apps.livestock.registration_replay.register_once`` (the contract the PWA queue introduced): sending the
same command again returns the stored 201 answer instead of a duplicate, and the same key with a
different body is refused with 409. Requests without the header behave exactly as before.
"""


def replay_create(request, operation, create):
    from apps.livestock.registration_replay import register_once

    return register_once(request, operation, create)


class ReplayableCreateMixin:
    """ViewSet mixin: ``create`` honours ``Idempotency-Key`` (operation = ``replay_operation`` or the basename)."""

    replay_operation = None

    def create(self, request, *args, **kwargs):
        parent = super().create
        return replay_create(request, self.replay_operation or self.basename, lambda: parent(request, *args, **kwargs))
