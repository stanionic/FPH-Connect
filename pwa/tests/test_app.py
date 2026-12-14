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


class DownloadResponse(io.BytesIO):
    def __init__(self, data):
        super().__init__(data)
        self.headers = Message()
        self.headers["Content-Length"] = str(len(data))

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        self.close()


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
    assert b'COMIT\xc3\x89 EX\xc3\x89CUTIF' in page.data
    assert b'FLEURIDOR Calixte' in page.data
    assert b'CHERY Sadrac' in page.data
    assert page.data.count(b'class="member-name"') >= 10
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
    assert b"fph-connect-shell-v21" in worker.data
    assert b'id="galleryHeading"' in page.data
    assert b'id="galleryList"' in page.data
    assert b'aria-roledescription="carrousel"' in page.data
    assert b'id="galleryToggleAutoplay"' in page.data
    assert b'id="galleryPrevious"' in page.data
    assert b'id="galleryNext"' in page.data
    assert b'id="loggedOutActions"' in page.data
    assert b'id="showLoginButton"' in page.data
    assert b'id="executiveAdministrationButton" class="button button-secondary"' in page.data
    assert b'id="executiveTable" class="committee-grid" tabindex="-1"' in page.data
    assert b'Votre session reste ouverte dans cet onglet.' in page.data
    assert b'id="loginForm" class="login-form" hidden' in page.data
    assert b'id="churchSection" class="content-section" aria-labelledby="churchHeading" hidden' in page.data
    assert b'<h2 id="churchHeading">MEOLs affili\xc3\xa9es</h2>' in page.data
    assert b'data-tab="gallery"' in admin.data
    assert b'id="galleryForm"' in admin.data
    assert b"photos JPEG, PNG ou WebP (10 Mo maximum)" in admin.data
    assert b"vid\xc3\xa9os MP4, WebM ou Ogg (50 Mo maximum)" in admin.data
    assert b"video/mp4,video/webm,video/ogg" in admin.data


def test_navigation_uses_labeled_icons_and_has_social_contact():
    page = create_app().test_client().get("/")
    navigation = page.data.split(b'<nav class="site-nav"', 1)[1].split(b"</nav>", 1)[0]

    assert b'aria-label="Accueil"' in navigation
    assert b'aria-label="Documents"' in navigation
    assert b'<use href="#icon-documents"/>' in navigation
    assert b'aria-label="Impression"' in navigation
    assert b'aria-label="Serveur"' in navigation
    assert b'<use href="#icon-server"/>' in navigation
    assert b'id="kivyLaunch"' in navigation
    assert navigation.index(b'aria-label="Impression"') < navigation.index(b'id="kivyLaunch"')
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


def test_app_downloads_require_server_access():
    with patch.dict("os.environ", {
        "FPH_ANDROID_DOWNLOAD_URL": "https://downloads.example/fph-connect.apk",
        "FPH_WINDOWS_DOWNLOAD_URL": "https://downloads.example/fph-connect.zip",
    }):
        client = create_app().test_client()

    assert client.post("/download/android").status_code == 401
    def deny_server_access(req, timeout):
        return APIResponse({"detail": "Accès refusé."}, status=403)

    with patch("pwa.app.urlopen", side_effect=deny_server_access) as upstream:
        response = client.post("/download/windows", headers={"Authorization": "Bearer denied"})

    assert response.status_code == 403
    assert upstream.call_count == 1


def test_authorized_users_can_download_kivy_release_assets():
    assets = (
        ("/download/android", "https://downloads.example/fph-connect.apk",
         "application/vnd.android.package-archive", "fph-connect-android.apk"),
        ("/download/windows", "https://downloads.example/fph-connect.zip",
         "application/zip", "fph-connect-windows.zip"),
    )
    with patch.dict("os.environ", {
        "FPH_ANDROID_DOWNLOAD_URL": assets[0][1],
        "FPH_WINDOWS_DOWNLOAD_URL": assets[1][1],
    }):
        client = create_app().test_client()

    for path, url, content_type, filename in assets:
        def fake_urlopen(req, timeout):
            if req.full_url.endswith("/api/v1/auth/server-access"):
                return APIResponse({"allowed": True})
            return DownloadResponse(b"application-binary")

        with patch("pwa.app.urlopen", side_effect=fake_urlopen) as upstream:
            response = client.post(path, headers={"Authorization": "Bearer approved"})

        assert response.status_code == 200
        assert response.data == b"application-binary"
        assert response.mimetype == content_type
        assert filename in response.headers["Content-Disposition"]
        assert upstream.call_count == 2
        assert upstream.call_args_list[0].args[0].full_url.endswith("/api/v1/auth/server-access")
        assert upstream.call_args_list[1].args[0].full_url == url


def test_windows_download_serves_local_portable_package_without_release():
    client = create_app().test_client()

    def fake_urlopen(req, timeout):
        assert req.full_url.endswith("/api/v1/auth/server-access")
        return APIResponse({"allowed": True})

    with patch.dict("os.environ", {"FPH_WINDOWS_DOWNLOAD_URL": ""}), \
            patch("pwa.app.urlopen", side_effect=fake_urlopen) as upstream:
        response = client.post("/download/windows", headers={"Authorization": "Bearer approved"})

    assert response.status_code == 200
    assert response.mimetype == "application/zip"
    assert "fph-connect-windows.zip" in response.headers["Content-Disposition"]
    assert len(response.data) > 0
    assert upstream.call_count == 1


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


def test_gallery_video_range_and_autoplay_script():
    client = create_app().test_client()
    captured = {}

    class PartialVideoResponse:
        status = 206

        def __init__(self):
            self.headers = Message()
            self.headers["Content-Type"] = "video/mp4"
            self.headers["Content-Range"] = "bytes 0-3/10"
            self.headers["Accept-Ranges"] = "bytes"

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def read(self):
            return b"ftyp"

    def fake_urlopen(req, timeout):
        captured["range"] = req.get_header("Range")
        return PartialVideoResponse()

    with patch("pwa.app.urlopen", side_effect=fake_urlopen):
        res = client.get("/api/gallery/vid-1/image", headers={"Range": "bytes=0-3"})
    script = client.get("/static/js/app.js")

    assert captured["range"] == "bytes=0-3"
    assert res.status_code == 206
    assert res.headers["Content-Range"] == "bytes 0-3/10"
    assert res.mimetype == "video/mp4"
    assert b"configureAutoplayVideo" in script.data
    assert b"video.muted = true" in script.data
    assert b"video.playsInline = true" in script.data
    assert b"gallery-card--video" in script.data

def test_local_kivy_launch_endpoint_spawns_client_only_from_loopback():
    app = create_app()
    app.config["KIVY_API_URL"] = "http://127.0.0.1:8000"
    client = app.test_client()

    class FakeProc:
        pid = 4242

    def fake_urlopen(req, timeout):
        return APIResponse({"allowed": True})

    with patch("pwa.app.subprocess.Popen", return_value=FakeProc()) as popen, \
            patch("pwa.app.urlopen", side_effect=fake_urlopen):
        ok = client.post(
            "/api/kivy/launch",
            environ_base={"REMOTE_ADDR": "127.0.0.1"},
            headers={"Host": "127.0.0.1:5000", "Authorization": "Bearer approved"},
        )
        forwarded = client.post(
            "/api/kivy/launch",
            environ_base={"REMOTE_ADDR": "127.0.0.1"},
            headers={"Host": "127.0.0.1:5000", "X-Forwarded-For": "203.0.113.5",
                     "Authorization": "Bearer approved"},
        )
        remote = client.post(
            "/api/kivy/launch",
            environ_base={"REMOTE_ADDR": "192.168.1.50"},
            headers={"Host": "192.168.1.50:5000", "Authorization": "Bearer approved"},
        )

    assert ok.status_code == 200
    assert ok.json == {"launched": True, "pid": 4242}
    popen.assert_called_once()
    assert popen.call_args.kwargs["env"]["FPH_API_URL"] == "http://127.0.0.1:8000"
    assert forwarded.status_code == 404
    assert remote.status_code == 404

def test_pwa_install_popup_is_available_to_all_visitors():
    page = create_app().test_client().get("/")
    assert b'id="pwaInstallDialog"' in page.data
    assert b'id="pwaInstallOpen"' not in page.data
    assert b'pwa-install-trigger' in page.data
    assert b'hidden' not in page.data.split(b'id="kivyLaunch"', 1)[1].split(b'>', 1)[0]
    assert b'<h2 id="kivyLaunchTitle">Serveur</h2>' in page.data


def test_server_access_and_kivy_launch_require_authorization():
    client = create_app().test_client()
    assert client.get("/api/server-access").status_code == 401
    assert client.post("/api/kivy/launch").status_code == 401
    with patch("pwa.app.urlopen", return_value=APIResponse({"detail": "Acc\u00e8s refus\u00e9."}, status=403)):
        assert client.get("/api/server-access", headers={"Authorization": "Bearer pub"}).status_code == 403
        assert client.post("/api/kivy/launch", headers={"Authorization": "Bearer pub"}).status_code == 403
