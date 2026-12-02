from .conftest import login, make_user


JPEG = b"\xff\xd8\xff" + b"test-image"


def test_seeded_gallery_is_public_and_only_contains_published_images(client):
    images = client.get("/api/v1/public/gallery")

    assert images.status_code == 200
    assert len(images.json()) == 7
    assert all(image["is_published"] for image in images.json())
    response = client.get(images.json()[0]["image_url"])
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/jpeg")
    assert response.content.startswith(b"\xff\xd8\xff")


def test_admin_can_publish_hide_restore_and_edit_gallery_images(client, root):
    upload = client.post(
        "/api/v1/admin/gallery",
        headers=root,
        data={
            "title": "Assemblée annuelle",
            "caption": "Rencontre de la fédération",
            "is_published": "false",
        },
        files={"file": ("assembly.jpeg", JPEG)},
    )
    assert upload.status_code == 201, upload.text
    image = upload.json()
    assert image["is_published"] is False
    assert image["id"] not in [item["id"] for item in client.get("/api/v1/public/gallery").json()]

    updated = client.patch(f"/api/v1/admin/gallery/{image['id']}", headers=root, json={
        "title": "Célébration FPH",
        "caption": "Une activité de la fédération",
        "is_published": True,
    })
    assert updated.status_code == 200
    assert updated.json()["title"] == "Célébration FPH"
    assert image["id"] in [item["id"] for item in client.get("/api/v1/public/gallery").json()]

    deleted = client.delete(f"/api/v1/admin/gallery/{image['id']}", headers=root)
    assert deleted.status_code == 204
    assert image["id"] not in [item["id"] for item in client.get("/api/v1/public/gallery").json()]

    restored = client.post(f"/api/v1/admin/gallery/{image['id']}/restore", headers=root)
    assert restored.status_code == 200
    assert restored.json()["is_deleted"] is False
    assert restored.json()["is_published"] is False


def test_gallery_management_requires_admin_permission(client, root):
    make_user(client, root, "gallery-member@example.org", "public")
    member = login(client, "gallery-member@example.org", "Passw0rd-long-1")

    response = client.get("/api/v1/admin/gallery", headers=member)

    assert response.status_code == 403


def test_gallery_rejects_mismatched_image_content(client, root):
    response = client.post(
        "/api/v1/admin/gallery",
        headers=root,
        data={
            "title": "Fichier incorrect",
            "is_published": "true",
        },
        files={"file": ("activity.jpeg", b"not an image")},
    )

    assert response.status_code == 422
