from django.utils.translation import gettext as translate_message
import logging

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Prefetch
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import AIConversation, AIFeedback, AIMessage
from .serializers import (
    AIConversationDetailSerializer,
    AIConversationSerializer,
    AIFeedbackSerializer,
    AIMessageSerializer,
    AIQuestionSerializer,
)
from .services.agro_context import AgroContextNotFound, build_agro_context
from .services.consumption import generation_metadata, record_generation_usage
from .services.provider_factory import get_ai_provider
from .services.providers import AIConfigurationError, AIProviderError
from .services.quota import (
    AIDisabledError,
    AIQuotaExceededError,
    consume_question,
    get_ai_quota,
    release_question,
)
from .services.health import failure_code
from .services.safety import classify_local_risk, emergency_prefix

logger = logging.getLogger(__name__)


class AIConversationViewSet(viewsets.ModelViewSet):
    permission_classes = (IsAuthenticated,)
    http_method_names = ("get", "post", "patch", "delete", "head", "options")

    def get_queryset(self):
        queryset = AIConversation.objects.filter(
            organization=self.request.user.organization, user=self.request.user
        ).exclude(subject=AIConversation.Subject.SUPPORT).annotate(messages_count=Count("messages")).order_by("-updated_at")
        if self.action == "retrieve":
            queryset = queryset.prefetch_related(Prefetch("messages", AIMessage.objects.all()))
        return queryset

    def get_serializer_class(self):
        return AIConversationDetailSerializer if self.action == "retrieve" else AIConversationSerializer

    def perform_create(self, serializer):
        serializer.save(organization=self.request.user.organization, user=self.request.user)

    def destroy(self, request, *args, **kwargs):
        conversation = self.get_object()
        conversation.is_active = False
        conversation.save(update_fields=("is_active", "updated_at"))
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=("post",), url_path="ask")
    def ask(self, request, pk=None):
        conversation = self.get_object()
        if not conversation.is_active:
            return Response({"detail": translate_message("Esta conversa está encerrada.")}, status=status.HTTP_409_CONFLICT)
        serializer = AIQuestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question = serializer.validated_data["question"]
        try:
            agro_context = build_agro_context(
                user=request.user,
                context_type=serializer.validated_data.get("context_type"),
                context_id=serializer.validated_data.get("context_id"),
            )
        except AgroContextNotFound as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

        try:
            consume_question(request.user)
        except AIDisabledError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except AIQuotaExceededError as exc:
            return Response({"detail": str(exc), "quota": get_ai_quota(request.user).to_dict()}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        message = AIMessage.objects.create(
            conversation=conversation, role=AIMessage.Role.USER, content=question,
            status=AIMessage.Status.PENDING,
        )
        if request.data.get("async") in (True, "true", "1", 1) and settings.AI_QUEUE_ENABLED:
            # Generation on the dedicated "ai" queue: the request returns at once and clients poll the message.
            message.safety_classification = {"pending_context": {
                "type": serializer.validated_data.get("context_type") or "", "id": str(serializer.validated_data.get("context_id") or ""),
            }}
            message.save(update_fields=("safety_classification", "updated_at"))
            from .tasks import generate_answer

            transaction.on_commit(lambda: generate_answer.apply_async(args=[str(message.pk)], queue=settings.AI_QUEUE))
            return Response({"message": AIMessageSerializer(message).data, "pending": True}, status=status.HTTP_202_ACCEPTED)
        code, payload = answer_question(request.user, conversation, message, agro_context.text if agro_context else "")
        payload.pop("answer_id", None)
        return Response(payload, status=code)

    @action(detail=True, methods=("get",), url_path=r"messages/(?P<message_id>[^/.]+)")
    def message_state(self, request, pk=None, message_id=None):
        """Polling of a queued question: its status and, when done, the assistant answer."""
        conversation = self.get_object()
        message = AIMessage.objects.filter(pk=message_id, conversation=conversation, role=AIMessage.Role.USER).first()
        if message is None:
            return Response({"detail": translate_message("Mensagem não encontrada.")}, status=status.HTTP_404_NOT_FOUND)
        result = (message.safety_classification or {}).get("result") or {}
        answer = AIMessage.objects.filter(pk=result.get("answer_id"), conversation=conversation).first() if result.get("answer_id") else None
        return Response({
            "status": message.status, "error_code": message.error_code, "detail": result.get("detail", ""), "blocked": result.get("blocked", False),
            "message": AIMessageSerializer(answer).data if answer else None, "quota": get_ai_quota(request.user).to_dict(),
        })


def answer_question(user, conversation, message, context_text):
    """Moderation → generation → output moderation for one pending user message. Returns (http status, body)."""
    question = message.content
    try:
        assistant = get_ai_provider()
        input_safety = assistant.moderate(question)
        local_safety = classify_local_risk(question)
        if input_safety["flagged"]:
            message.status = AIMessage.Status.BLOCKED
            message.safety_classification = {"input": input_safety, "local": local_safety.to_dict()}
            message.save(update_fields=("status", "safety_classification", "updated_at"))
            release_question(user)
            return status.HTTP_422_UNPROCESSABLE_ENTITY, {"detail": translate_message("Não posso responder a essa solicitação por segurança."), "blocked": True}

        message.status = AIMessage.Status.COMPLETED
        message.safety_classification = {"input": input_safety, "local": local_safety.to_dict()}
        message.save(update_fields=("status", "safety_classification", "updated_at"))
        history = list(
            conversation.messages.filter(status=AIMessage.Status.COMPLETED)
            .exclude(id=message.id).order_by("-created_at")[:12]
        )
        history.reverse()
        answer = assistant.generate(user=user, conversation=conversation, question=question, history=history, context=context_text)
        output_safety = assistant.moderate(answer.text)
        if output_safety["flagged"]:
            AIMessage.objects.create(
                conversation=conversation, role=AIMessage.Role.ASSISTANT,
                content="", status=AIMessage.Status.BLOCKED,
                provider=answer.provider, model=answer.model,
                input_tokens=answer.input_tokens, output_tokens=answer.output_tokens,
                latency_ms=answer.latency_ms,
                fallback_count=max(len(answer.attempts) - 1, 0),
                provider_attempts=list(answer.attempts), **generation_metadata(answer),
            )
            record_generation_usage(user, answer)
            message.status = AIMessage.Status.BLOCKED
            message.safety_classification["output"] = output_safety
            message.save(update_fields=("status", "safety_classification", "updated_at"))
            release_question(user)
            return status.HTTP_422_UNPROCESSABLE_ENTITY, {"detail": translate_message("A resposta foi retida pela verificação de segurança."), "blocked": True}

        content = f"{emergency_prefix()}{answer.text}" if local_safety.emergency else answer.text
        assistant_message = AIMessage.objects.create(
            conversation=conversation,
            role=AIMessage.Role.ASSISTANT,
            content=content,
            status=AIMessage.Status.COMPLETED,
            model=answer.model,
            provider=answer.provider,
            fallback_count=max(len(answer.attempts) - 1, 0),
            provider_attempts=list(answer.attempts),
            input_tokens=answer.input_tokens,
            output_tokens=answer.output_tokens,
            latency_ms=answer.latency_ms,
            safety_classification={"output": output_safety, "local": local_safety.to_dict()},
            openai_response_id=answer.response_id,
            **generation_metadata(answer),
        )
        record_generation_usage(user, answer)
        if conversation.title == "Nova conversa":
            conversation.title = question[:157] + ("..." if len(question) > 157 else "")
        if answer.response_id and settings.OPENAI_AI_STORE_RESPONSES:
            conversation.openai_previous_response_id = answer.response_id
        conversation.save(update_fields=("title", "openai_previous_response_id", "updated_at"))
        return status.HTTP_201_CREATED, {"message": AIMessageSerializer(assistant_message).data, "quota": get_ai_quota(user).to_dict(), "answer_id": str(assistant_message.pk)}
    except AIConfigurationError as exc:
        message.status = AIMessage.Status.FAILED
        message.error_code = "not_configured"
        message.save(update_fields=("status", "error_code", "updated_at"))
        release_question(user)
        return status.HTTP_503_SERVICE_UNAVAILABLE, {"detail": str(exc)}
    except AIProviderError as exc:
        message.status = AIMessage.Status.FAILED
        attempts = list(getattr(exc, "attempts", ()))
        message.error_code = failure_code(attempts)
        message.provider_attempts = attempts
        message.fallback_count = max(len(attempts) - 1, 0)
        message.save(update_fields=("status", "error_code", "provider_attempts", "fallback_count", "updated_at"))
        release_question(user)
        return status.HTTP_503_SERVICE_UNAVAILABLE, {"detail": str(exc)}
    except Exception:
        logger.exception("Falha inesperada ao processar pergunta do Assistente IA")
        message.status = AIMessage.Status.FAILED
        message.error_code = "internal_error"
        message.save(update_fields=("status", "error_code", "updated_at"))
        release_question(user)
        return status.HTTP_503_SERVICE_UNAVAILABLE, {"detail": translate_message("Não foi possível concluir a resposta.")}


class AIFeedbackViewSet(mixins.CreateModelMixin, viewsets.GenericViewSet):
    permission_classes = (IsAuthenticated,)
    serializer_class = AIFeedbackSerializer
    queryset = AIFeedback.objects.none()


@api_view(("GET",))
@permission_classes((IsAuthenticated,))
def usage(request):
    if not request.user.organization_id:
        return Response({"detail": translate_message("Usuário sem organização.")}, status=status.HTTP_400_BAD_REQUEST)
    return Response(get_ai_quota(request.user).to_dict())
