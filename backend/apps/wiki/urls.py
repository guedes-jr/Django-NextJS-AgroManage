from rest_framework.routers import DefaultRouter
from django.urls import path

from .views import ArticleViewSet, BookViewSet, ChapterViewSet
from .media import UploadWikiAsset, PrivateWikiAsset
from . import engagement, improvements

router = DefaultRouter()
router.register("books", BookViewSet, basename="wiki-book")
router.register("chapters", ChapterViewSet, basename="wiki-chapter")
router.register("articles", ArticleViewSet, basename="wiki-article")
urlpatterns = [path("improvements/", improvements.platform_improvements, name="wiki-platform-improvements"), path("improvements/<uuid:request_id>/", improvements.platform_improvement, name="wiki-platform-improvement"), path("improvements/attachments/<uuid:attachment_id>/", improvements.improvement_attachment, name="wiki-platform-improvement-attachment"), path("engagement/", engagement.platform_engagement, name="wiki-platform-engagement"), path("comments/", engagement.platform_comments, name="wiki-platform-comments"), path("comments/<uuid:comment_id>/moderate/", engagement.platform_moderate_comment, name="wiki-platform-comment-moderate"), path("media/", UploadWikiAsset.as_view(), name="wiki-media-upload"), path("media/<uuid:pk>/", PrivateWikiAsset.as_view(), name="wiki-media-private")] + router.urls
