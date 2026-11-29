from rest_framework.routers import DefaultRouter
from django.urls import path

from .views import PublicArticleViewSet, PublicBookViewSet, PublicSitemapViewSet
from .media import PublicWikiAsset

router = DefaultRouter()
router.register("articles", PublicArticleViewSet, basename="public-wiki-article")
router.register("books", PublicBookViewSet, basename="public-wiki-book")
router.register("sitemap", PublicSitemapViewSet, basename="public-wiki-sitemap")
urlpatterns = [path("media/<uuid:pk>/", PublicWikiAsset.as_view(), name="wiki-media-public")] + router.urls
