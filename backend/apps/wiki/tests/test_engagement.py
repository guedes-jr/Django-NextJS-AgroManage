from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from apps.organizations.models import Organization
from apps.platform_admin.models import PlatformStaffProfile
from apps.wiki.models import WikiArticle, WikiBook, WikiComment, WikiRevision

User = get_user_model()


class WikiEngagementTests(APITestCase):
    def setUp(self):
        book = WikiBook.objects.create(name="Suinocultura", slug="suinocultura")
        self.article = WikiArticle.objects.create(book=book, slug="cobertura", title="Cobertura", body={"type": "doc", "content": []})
        revision = WikiRevision.objects.create(article=self.article, title="Cobertura", body={"type": "doc", "content": []}, book_name=book.name, book_identity=book.pk)
        self.article.published_revision = revision
        self.article.save()
        org = Organization.objects.create(name="Org Wiki", slug="org-wiki")
        self.user = User.objects.create_user(email="leitor@example.invalid", password="x", organization=org, role="operator", full_name="Ana Souza")
        self.base = "/api/v1/wiki/articles/cobertura/"

    def test_public_summary_and_signed_in_actions(self):
        data = self.client.get(self.base + "engagement/").json()
        self.assertFalse(data["signed_in"])
        self.assertEqual(self.client.post(self.base + "rating/", {"score": 5}, format="json").status_code, 401)
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.post(self.base + "rating/", {"score": 6}, format="json").status_code, 400)
        self.client.post(self.base + "rating/", {"score": 4}, format="json")
        data = self.client.post(self.base + "reactions/", {"emoji": "like"}, format="json").json()
        self.assertEqual(data["my_reactions"], ["like"])
        data = self.client.post(self.base + "reactions/", {"emoji": "like"}, format="json").json()
        self.assertEqual(data["my_reactions"], [])
        data = self.client.post(self.base + "favorite/").json()
        self.assertTrue(data["favorite"])
        data = self.client.post(self.base + "comments/", {"body": "Ajudou muito!"}, format="json").json()
        self.assertEqual((data["comments"][0]["author"], data["comments"][0]["mine"]), ("Ana", True))
        self.assertEqual((data["rating"]["average"], data["rating"]["mine"]), (4.0, 4))
        self.assertEqual(self.client.get("/api/v1/wiki/favorites/").json()[0]["slug"], "cobertura")

    def test_platform_moderation_hides_comment(self):
        comment = WikiComment.objects.create(article=self.article, user=self.user, body="Spam")
        staff = User.objects.create_user(email="mod@platform.local", password="x")
        PlatformStaffProfile.objects.create(user=staff, role="platform_admin")
        self.client.force_authenticate(staff)
        stats = self.client.get("/api/v1/platform/wiki/engagement/").json()["results"][0]
        self.assertEqual(stats["comments_visible"], 1)
        self.client.post(f"/api/v1/platform/wiki/comments/{comment.pk}/moderate/", {"action": "hide", "reason": "spam"}, format="json")
        self.assertEqual(self.client.get(self.base + "engagement/").json()["comments_count"], 0)
        self.assertEqual(self.client.get("/api/v1/platform/wiki/comments/?status=hidden").json()[0]["moderation_reason"], "spam")
