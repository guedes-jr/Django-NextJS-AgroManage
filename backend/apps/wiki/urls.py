from rest_framework.routers import DefaultRouter
from django.urls import path

from .views import ArticleViewSet, BookViewSet, ChapterViewSet
from .media import UploadWikiAsset, PrivateWikiAsset

router = DefaultRouter()
router.register("books", BookViewSet, basename="wiki-book")
router.register("chapters", ChapterViewSet, basename="wiki-chapter")
router.register("articles", ArticleViewSet, basename="wiki-article")
urlpatterns = [path("media/", UploadWikiAsset.as_view(), name="wiki-media-upload"), path("media/<uuid:pk>/", PrivateWikiAsset.as_view(), name="wiki-media-private")] + router.urls
