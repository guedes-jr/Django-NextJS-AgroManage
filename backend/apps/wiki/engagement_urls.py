from django.urls import path

from . import engagement, improvements

urlpatterns = [
    path("articles/<slug:slug>/engagement/", engagement.engagement, name="wiki-engagement"),
    path("articles/<slug:slug>/rating/", engagement.rate, name="wiki-rating"),
    path("articles/<slug:slug>/reactions/", engagement.react, name="wiki-reaction"),
    path("articles/<slug:slug>/favorite/", engagement.favorite, name="wiki-favorite"),
    path("articles/<slug:slug>/comments/", engagement.comment, name="wiki-comment"),
    path("comments/<uuid:comment_id>/", engagement.delete_comment, name="wiki-comment-delete"),
    path("favorites/", engagement.my_favorites, name="wiki-favorites"),
    path("improvements/", improvements.improvements, name="wiki-improvements"),
    path("improvements/attachments/<uuid:attachment_id>/", improvements.improvement_attachment, name="wiki-improvement-attachment"),
]
