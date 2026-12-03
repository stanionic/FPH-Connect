import io
import json
from email.message import Message
from unittest.mock import patch

from pwa.app import create_app


class APIResponse:
    def __init__(self, data, status=200):
        self.data = json.dumps(data).encode()
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def read(self):
        return self.data


class InvalidJSONResponse(APIResponse):
    def read(self):
        return b"not-json"


class ImageAPIResponse:
    status = 200

    def __init__(self):
        self.headers = Message()
        self.headers["Content-Type"] = "image/jpeg"

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def read(self):
        return b"\xff\xd8\xffimage"


def test_pwa_pages_and_manifest():
    client = create_app().test_client()

    page = client.get("/")
    admin = client.get("/admin")
    offline = client.get("/offline")
    not_found = client.get("/missing-page")
    manifest = client.get("/manifest.webmanifest")
    worker = client.get("/service-worker.js")

    assert page.status_code == 200
    assert b"FPH Connect" in page.data
    assert b'id="organizationSection"' in page.data
    for rendered_page in (page, offline, not_found):
        assert b"Une question ou un projet" in rendered_page.data
        assert b'href="https://wa.me/50948592888"' in rendered_page.data
        assert b"WhatsApp" in rendered_page.data
        assert b"+509 4859 2888" in rendered_page.data
        assert b'id="kivyLaunch"' in rendered_page.data
        assert b'id="kivyLaunchDialog"' in rendered_page.data
    assert offline.status_code == 200
    assert not_found.status_code == 404
    assert manifest.mimetype == "application/manifest+json"
    assert manifest.json["display"] == "standalone"
    assert worker.status_code == 200
    assert worker.headers["Service-Worker-Allowed"] == "/"
    assert worker.headers["Cache-Control"] == "no-cache"
    assert b"fph-connect-shell-v17" in worker.data
    assert b'id="galleryHeading"' in page.data
    assert b'id="galleryList"' in page.data
    assert b'aria-roledescription="carrousel"' in page.data
    assert b'id="galleryToggleAutoplay"' in page.data
    assert b'id="galleryPrevious"' in page.data
    assert b'id="galleryNext"' in page.data
    assert b'id="loggedOutActions"' in page.data
    assert b'id="showLoginButton"' in page.data
    assert b'Votre session reste ouverte dans cet onglet.' in page.data
    assert b'id="loginForm" class="login-form" hidden' in page.data
    assert b'id="churchSection" class="content-section" aria-labelledby="churchHeading" hidden' in page.data
    assert b'<h2 id="churchHeading">MEOLs affili\xc3\xa9es</h2>' in page.data
    assert b'data-tab="gallery"' in admin.data
    assert b'id="galleryForm"' in admin.data


def test_navigation_uses_labeled_icons_and_has_social_contact():
    page = create_app().test_client().get("/")
    navigation = page.data.split(b'<nav class="site-nav"', 1)[1].split(b"</nav>", 1)[0]

    assert b'aria-label="Accueil"' in navigation
    assert b'aria-label="Documents"' in navigation
    assert b'<use href="#icon-documents"/>' in navigation
    assert b'aria-label="Impression"' in navigation
    assert b'aria-label="Application Kivy"' in navigation
    assert b'aria-label="Sociomedia"' in navigation
    assert b'SOCIOMEDIA' not in navigation
    assert b'class="site-nav-sociomedia"' in navigation
    assert b'href="#socialMedia"' in navigation
    assert b"https://wa.me/50948592888" not in navigation


def test_footer_links_each_social_profile_once():
    page = create_app().test_client().get("/")
    social_links = page.data.split(b'<nav class="social-links', 1)[1].split(b"</nav>", 1)[0]

    assert b'<nav class="social-links footer-social-panel" aria-label="R\xc3\xa9seaux sociaux">' in page.data
    assert b'<h2 id="socialMedia">CONTACT</h2>' in social_links
    for link in (
        b'href="https://youtube.com/@rtnv-news?si=5RdbvI1ccpBZtaGG"',
        b'href="https://www.facebook.com/share/p/1A5pVVMTAv/"',
        b'href="https://www.tiktok.com/@fednovha_n221?_r=1&amp;_t=ZP-9Bs7Aol8pix"',
        b'href="https://x.com/RTNV2021"',
        b'href="https://wa.me/50948592888"',
    ):
        assert social_links.count(link) == 1


def test_kivy_launch_uses_desktop_api_url():
    app = create_app()
    app.config["KIVY_API_URL"] = "https://api.fph.example"
    client = app.test_client()

    page = client.get("/")
    config = client.get("/api/config")
    script = client.get("/static/js/app.js")

    assert b'data-kivy-api-url="https://api.fph.example"' in page.data
    assert b'data-android-download-url="/download/android"' in page.data
    assert b'data-windows-download-url="/download/windows"' in page.data
    assert config.json["kivy_api_url"] == "https://api.fph.example"
    assert config.headers["Cache-Control"] == "no-store"
    assert b'new URL("fph-connect://launch")' in script.data
    assert b'launchUrl.searchParams.set("api", kivyLaunchButton.dataset.kivyApiUrl)' in script.data


def test_app_download_endpoints_redirect_to_configured_release_assets():
    app = create_app()
    app.config["ANDROID_DOWNLOAD_URL"] = "https://downloads.example/fph-connect.apk"
    app.config["WINDOWS_DOWNLOAD_URL"] = "https://downloads.example/fph-connect.zip"
    client = app.test_client()

    android = client.get("/download/android")
    windows = client.get("/download/windows")

    assert android.status_code == 302
    assert android.headers["Location"] == app.config["ANDROID_DOWNLOAD_URL"]
    assert windows.status_code == 302
    assert windows.headers["Location"] == app.config["WINDOWS_DOWNLOAD_URL"]


def test_login_is_proxied_without_enabling_cross_origin_requests():
    client = create_app().test_client()
    captured = {}

    def fake_urlopen(req, timeout):
        captured["url"] = req.full_url
        captured["body"] = json.loads(req.data)
        captured["timeout"] = timeout
        return APIResponse({"access_token": "temporary"})

    with patch("pwa.app.urlopen", side_effect=fake_urlopen):
        response = client.post("/api/login", json={"identifier": "member", "password": "secret"})

    assert response.status_code == 200
    assert response.json["access_token"] == "temporary"
    assert response.headers["Cache-Control"] == "no-store"
    assert captured["url"].endswith("/api/v1/auth/login")
    assert captured["body"]["identifier"] == "member"
    assert captured["body"]["device_label"] == "FPH Connect PWA"
    assert captured["timeout"] == 10
    assert "Access-Control-Allow-Origin" not in response.headers


def test_login_rejects_non_json_request_body():
    response = create_app().test_client().post("/api/login", data="not json")

    assert response.status_code == 400
    assert response.json["detail"] == "Le corps JSON est requis."


def test_authenticated_routes_forward_bearer_token():
    client = create_app().test_client()
    captured = {}

    def fake_urlopen(req, timeout):
        captured["authorization"] = req.get_header("Authorization")
        captured["url"] = req.full_url
        return APIResponse({"full_name": "Membre"})

    with patch("pwa.app.urlopen", side_effect=fake_urlopen):
        unauthorized = client.get("/api/me")
        response = client.get("/api/me", headers={"Authorization": "Bearer session-token"})

    assert unauthorized.status_code == 401
    assert response.status_code == 200
    assert response.json["full_name"] == "Membre"
    assert captured["authorization"] == "Bearer session-token"


def test_invalid_upstream_json_returns_service_error():
    client = create_app().test_client()

    with patch("pwa.app.urlopen", return_value=InvalidJSONResponse({})):
        response = client.get("/api/events")

    assert response.status_code == 502
    assert response.json["detail"] == "Le serveur FPH a renvoyé une réponse invalide."


def test_public_church_search_is_forwarded():
    client = create_app().test_client()
    captured = {}

    def fake_urlopen(req, timeout):
        captured["url"] = req.full_url
        return APIResponse([])

    with patch("pwa.app.urlopen", side_effect=fake_urlopen):
        response = client.get("/api/churches?q=Église&department=Ouest")

    assert response.status_code == 200
    assert response.json == []
    assert "department=Ouest" in captured["url"]
    assert "q=%C3%89glise" in captured["url"]


def test_organizations_require_auth_and_forward_pagination_to_shared_api():
    client = create_app().test_client()
    captured = {}

    def fake_urlopen(req, timeout):
        captured["authorization"] = req.get_header("Authorization")
        captured["url"] = req.full_url
        return APIResponse([{"id": "org-1", "name": "Église FPH"}])

    with patch("pwa.app.urlopen", side_effect=fake_urlopen):
        unauthorized = client.get("/api/organizations")
        response = client.get(
            "/api/organizations?q=Église&department=Ouest&limit=100&offset=200",
            headers={"Authorization": "Bearer session-token"},
        )

    assert unauthorized.status_code == 401
    assert response.status_code == 200
    assert response.json[0]["name"] == "Église FPH"
    assert captured["authorization"] == "Bearer session-token"
    assert captured["url"].endswith(
        "/api/v1/organizations?limit=100&offset=200&q=%C3%89glise&department=Ouest"
    )


def test_organizations_reject_invalid_pagination():
    client = create_app().test_client()
    headers = {"Authorization": "Bearer session-token"}

    invalid_number = client.get("/api/organizations?limit=oops", headers=headers)
    invalid_range = client.get("/api/organizations?limit=201", headers=headers)
    invalid_search = client.get(f"/api/organizations?q={'x' * 101}", headers=headers)

    assert invalid_number.status_code == 400
    assert invalid_range.status_code == 400
    assert invalid_search.status_code == 400


def test_api_unavailable_returns_service_error():
    client = create_app().test_client()

    with patch("pwa.app.urlopen", side_effect=OSError("unavailable")):
        response = client.get("/api/events")

    assert response.status_code == 502
    assert "indisponible" in response.json["detail"]


def test_gallery_routes_proxy_public_images_and_admin_uploads():
    client = create_app().test_client()
    captured = {}
    headers = {"Authorization": "Bearer admin-session"}

    def fake_urlopen(req, timeout):
        captured["url"] = req.full_url
        captured["method"] = req.method
        captured["authorization"] = req.get_header("Authorization")
        captured["content_type"] = req.get_header("Content-type")
        captured["body"] = req.data
        if req.full_url.endswith("/image"):
            return ImageAPIResponse()
        status = 201 if req.method == "POST" else 200
        return APIResponse([{"id": "image-1"}], status=status)

    with patch("pwa.app.urlopen", side_effect=fake_urlopen):
        public = client.get("/api/gallery")
        image = client.get("/api/gallery/image-1/image")
        unauthorized = client.get("/api/admin/gallery")
        uploaded = client.post(
            "/api/admin/gallery",
            data={
                "title": "Activité FPH",
                "caption": "Rencontre annuelle",
                "is_published": "true",
                "file": (io.BytesIO(b"\xff\xd8\xffimage"), "activity.jpeg"),
            },
            headers=headers,
        )

    assert public.status_code == 200
    assert public.json == [{"id": "image-1", "image_url": "/api/gallery/image-1/image"}]
    assert image.status_code == 200
    assert image.mimetype == "image/jpeg"
    assert image.data == b"\xff\xd8\xffimage"
    assert unauthorized.status_code == 401
    assert uploaded.status_code == 201
    assert captured["url"].endswith("/api/v1/admin/gallery")
    assert captured["method"] == "POST"
    assert captured["authorization"] == "Bearer admin-session"
    assert captured["content_type"].startswith("multipart/form-data; boundary=")
    assert b"Activit\xc3\xa9 FPH" in captured["body"]
