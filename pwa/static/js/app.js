(() => {
    const TOKEN_KEY = "fph_token";
    let accessToken = null;

    function readStoredToken() {
        try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
    }

    function storeToken(value) {
        accessToken = value || null;
        try {
            if (accessToken) sessionStorage.setItem(TOKEN_KEY, accessToken);
            else sessionStorage.removeItem(TOKEN_KEY);
        } catch { /* stockage indisponible : la session reste en mémoire */ }
    }

    accessToken = readStoredToken();
    const PUBLIC_CACHE_DB = "fph-connect-pwa";
    const PUBLIC_CACHE_STORE = "public-data";
    const ORG_TYPE_LABELS = {
        mission: "Mission", eglise: "Église", organisation: "Organisation", ligue: "Ligue",
        ministere: "Ministère", ecole: "École", oeuvre_sociale: "Œuvre sociale",
        association: "Association", departement: "Département", autre: "Autre",
    };

    function openPublicCache() {
        if (!("indexedDB" in window)) return Promise.resolve(null);
        return new Promise(resolve => {
            const request = indexedDB.open(PUBLIC_CACHE_DB, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(PUBLIC_CACHE_STORE);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => resolve(null);
        });
    }

    async function readPublicCache(key) {
        const db = await openPublicCache();
        if (!db) return null;
        return new Promise(resolve => {
            const request = db.transaction(PUBLIC_CACHE_STORE).objectStore(PUBLIC_CACHE_STORE).get(key);
            request.onsuccess = () => { db.close(); resolve(request.result || null); };
            request.onerror = () => { db.close(); resolve(null); };
        });
    }

    async function writePublicCache(key, value) {
        const db = await openPublicCache();
        if (!db) return;
        await new Promise(resolve => {
            const request = db.transaction(PUBLIC_CACHE_STORE, "readwrite")
                .objectStore(PUBLIC_CACHE_STORE).put(value, key);
            request.onsuccess = request.onerror = () => resolve();
        });
        db.close();
    }

    async function publicApi(path) {
        try {
            const data = await api(path);
            await writePublicCache(path, data);
            return { data, cached: false };
        } catch (error) {
            const data = await readPublicCache(path);
            if (data) return { data, cached: true };
            throw error;
        }
    }
    const loginForm = document.querySelector("#loginForm");
    const loggedOutActions = document.querySelector("#loggedOutActions");
    const showLoginButton = document.querySelector("#showLoginButton");
    const authMessage = document.querySelector("#authMessage");
    const accountDetails = document.querySelector("#accountDetails");
    const logoutButton = document.querySelector("#logoutButton");
    const changePasswordForm = document.querySelector("#changePasswordForm");
    const adminSection = document.querySelector("#adminSection");
    const adminChurchSection = document.querySelector("#adminChurchSection");
    const adminEventSection = document.querySelector("#adminEventSection");
    const churchSection = document.querySelector("#churchSection");
    const organizationSection = document.querySelector("#organizationSection");
    const organizationPageSize = 100;
    let organizationOffset = 0;

    const kivyLaunchButton = document.querySelector("#kivyLaunch");
    const kivyLaunchDialog = document.querySelector("#kivyLaunchDialog");
    const kivyLaunchClose = document.querySelector("#kivyLaunchClose");
    const kivyLaunchMessage = document.querySelector("#kivyLaunchMessage");
    const kivyIOSNotice = document.querySelector("#kivyIOSNotice");
    const kivyAndroidDownload = document.querySelector("#kivyAndroidDownload");
    const kivyWindowsDownload = document.querySelector("#kivyWindowsDownload");
    let kivyLaunchTimer = null;

    async function downloadKivyApplication(button) {
        if (!accessToken) {
            showKivyLaunchHelp("Veuillez vous connecter pour télécharger l'application de service.");
            return;
        }
        try {
            const response = await fetch(button.dataset.downloadUrl, {
                method: "POST",
                headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` },
                cache: "no-store",
            });
            if (!response.ok) {
                let detail = "Le téléchargement a échoué.";
                try {
                    const payload = await response.json();
                    if (typeof payload.detail === "string") detail = payload.detail;
                } catch { /* réponse d'erreur sans JSON */ }
                throw new Error(detail);
            }
            const objectUrl = URL.createObjectURL(await response.blob());
            const link = document.createElement("a");
            link.href = objectUrl;
            link.download = button.dataset.downloadName;
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } catch (error) {
            showKivyLaunchHelp(error.message || "Le téléchargement a échoué.");
        }
    }

    document.querySelectorAll(".app-download-button").forEach(button => {
        button.addEventListener("click", () => downloadKivyApplication(button));
    });

    function cancelKivyLaunchFallback() {
        window.clearTimeout(kivyLaunchTimer);
        kivyLaunchTimer = null;
    }

    function showKivyLaunchHelp(message, isIOS = false) {
        if (!kivyLaunchDialog) return;
        if (kivyLaunchMessage) kivyLaunchMessage.textContent = message;
        if (kivyIOSNotice) kivyIOSNotice.hidden = !isIOS;
        if (kivyAndroidDownload) kivyAndroidDownload.hidden = isIOS;
        if (kivyWindowsDownload) kivyWindowsDownload.hidden = isIOS;
        if (!kivyLaunchDialog.open) {
            if (typeof kivyLaunchDialog.showModal === "function") kivyLaunchDialog.showModal();
            else kivyLaunchDialog.setAttribute("open", "");
        }
    }

    function closeKivyLaunchHelp() {
        if (!kivyLaunchDialog) return;
        if (typeof kivyLaunchDialog.close === "function") kivyLaunchDialog.close();
        else kivyLaunchDialog.removeAttribute("open");
    }

    if (kivyLaunchButton) {
        kivyLaunchButton.addEventListener("click", async () => {
            // Vérifier si l'utilisateur est connecté
            if (!accessToken) {
                showKivyLaunchHelp("Veuillez vous connecter pour accéder aux applications locales. Seuls les utilisateurs validés par le SuperAdmin peuvent télécharger les applications de service.");
                return;
            }

            // Le serveur vérifie l'autorisation accordée par le SuperAdmin.
            try {
                await api("/api/server-access");
            } catch (error) {
                showKivyLaunchHelp(error.message || "Accès réservé au personnel validé par le SuperAdmin.");
                return;
            }

            const userAgent = navigator.userAgent || "";
            const isIOS = /iPad|iPhone|iPod/i.test(userAgent)
                || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
            if (/Android/i.test(userAgent)) {
                downloadKivyApplication(kivyAndroidDownload);
                return;
            }
            if (isIOS) {
                showKivyLaunchHelp(
                    "L'installation native iPhone/iPad est reportée. Utilisez la PWA depuis l'écran d'accueil.",
                    true
                );
                return;
            }
            const launchUrl = new URL("fph-connect://launch");
            if (kivyLaunchButton.dataset.kivyApiUrl) {
                launchUrl.searchParams.set("api", kivyLaunchButton.dataset.kivyApiUrl);
            }
            cancelKivyLaunchFallback();
            try {
                window.location.href = launchUrl.toString();
            } catch {
                showKivyLaunchHelp("Le navigateur n'a pas pu ouvrir FPH Connect. Téléchargez l'application pour Windows ou Android.");
                return;
            }
            kivyLaunchTimer = window.setTimeout(() => {
                if (!document.hidden) {
                    showKivyLaunchHelp("Application Windows introuvable. Téléchargez-la, puis relancez ce bouton.");
                }
            }, 1800);
        });
        if (kivyLaunchClose) kivyLaunchClose.addEventListener("click", closeKivyLaunchHelp);
        if (kivyLaunchDialog) kivyLaunchDialog.addEventListener("close", cancelKivyLaunchFallback);
        window.addEventListener("blur", cancelKivyLaunchFallback);
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) cancelKivyLaunchFallback();
        });
    }

    // La console d'administration charge admin.js et n'a pas de formulaire de connexion :
    // app.js ne doit pas s'y exécuter (sinon addEventListener sur null).
    if (!loginForm) return;

    function messageText(data) {
        const detail = data && data.detail;
        if (typeof detail === "string") return detail;
        if (Array.isArray(detail)) return detail.map(item => item.msg).filter(Boolean).join(" ");
        return "Une erreur est survenue. Veuillez réessayer.";
    }

    async function api(path, options = {}) {
        const headers = { Accept: "application/json", ...(options.headers || {}) };
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        if (options.body) headers["Content-Type"] = "application/json";
        const response = await fetch(path, { ...options, headers, cache: "no-store" });
        let data = null;
        if (response.status !== 204) {
            try {
                data = await response.json();
            } catch {
                throw new Error("Le serveur a renvoyé une réponse invalide. Veuillez réessayer.");
            }
        }
        if (!response.ok) throw new Error(messageText(data));
        return data;
    }

    function setAuthMessage(text, success = false) {
        authMessage.textContent = text;
        authMessage.classList.toggle("success", success);
    }

    function showAccount(user) {
        loggedOutActions.hidden = true;
        loginForm.hidden = true;
        accountDetails.hidden = false;
        logoutButton.hidden = false;
        document.querySelector("#accountHeading").textContent = "Votre espace";
        document.querySelector("#welcomeMessage").textContent = `Bonjour ${user.full_name}.`;
        changePasswordForm.hidden = !user.must_change_password;
        if (user.must_change_password) {
            setAuthMessage("Pour protéger votre compte, changez votre mot de passe avant de continuer.");
        } else {
            setAuthMessage("");
        }

        const kivyLaunchButton = document.querySelector("#kivyLaunch");
        if (kivyLaunchButton) {
            const permissions = Array.isArray(user.permissions) ? user.permissions : [];
            kivyLaunchButton.hidden = user.role !== "superadmin" && !permissions.includes("server:access");
        }

        if (user.role === "superadmin") {
            adminSection.hidden = false;
            adminChurchSection.hidden = false;
            adminEventSection.hidden = false;
            loadUsers();
            loadAdminChurches();
            loadAdminEvents();
        } else {
            adminSection.hidden = true;
            adminChurchSection.hidden = true;
            adminEventSection.hidden = true;
        }
        churchSection.hidden = false;
        loadChurches();
        organizationSection.hidden = false;
        organizationOffset = 0;
        loadOrganizations();
    }

    function showLoggedOut() {
        accessToken = null;
        storeToken(null);
        loggedOutActions.hidden = false;
        showLoginButton.setAttribute("aria-expanded", "false");
        loginForm.hidden = true;
        accountDetails.hidden = true;
        logoutButton.hidden = true;
        changePasswordForm.hidden = true;
        changePasswordForm.reset();
        document.querySelector("#accountHeading").textContent = "Connexion";
        document.querySelector("#password").value = "";
        adminSection.hidden = true;
        adminChurchSection.hidden = true;
        adminEventSection.hidden = true;
        churchSection.hidden = true;
        document.querySelector("#churchSearch").reset();
        document.querySelector("#churchList").replaceChildren();
        document.querySelector("#churchStatus").textContent = "";
        organizationSection.hidden = true;
        document.querySelector("#organizationList").replaceChildren();
        document.querySelector("#organizationStatus").textContent = "";
        document.querySelector("#organizationPrevious").disabled = true;
        document.querySelector("#organizationNext").disabled = true;
        document.querySelector("#adminChurchList").replaceChildren();

        // Cacher le bouton Serveur quand déconnecté
        const kivyLaunchButton = document.querySelector("#kivyLaunch");
        if (kivyLaunchButton) {
            kivyLaunchButton.hidden = true;
        }

        document.querySelector("#adminChurchStatus").textContent = "";
        document.querySelector("#adminEventList").replaceChildren();
        document.querySelector("#adminEventStatus").textContent = "";
    }

    function appendText(parent, tag, text, className) {
        const element = document.createElement(tag);
        element.textContent = text || "";
        if (className) element.className = className;
        parent.append(element);
        return element;
    }

    function renderChurches(churches) {
        const list = document.querySelector("#churchList");
        list.replaceChildren();
        for (const church of churches) {
            const card = document.createElement("article");
            card.className = "data-card";
            appendText(card, "h3", church.official_name);
            appendText(card, "p", [church.commune, church.department].filter(Boolean).join(", "));
            if (church.address) appendText(card, "p", church.address);
            if (church.contact_phone) appendText(card, "p", church.contact_phone);
            list.append(card);
        }
        document.querySelector("#churchStatus").textContent =
            churches.length ? `${churches.length} église(s) affichée(s).` : "Aucune église trouvée.";
    }

    function renderEvents(events) {
        const list = document.querySelector("#eventList");
        list.replaceChildren();
        for (const event of events) {
            const card = document.createElement("article");
            card.className = "data-card";
            appendText(card, "h3", event.title);
            const start = new Date(event.starts_at);
            appendText(card, "p", Number.isNaN(start.getTime())
                ? event.starts_at
                : new Intl.DateTimeFormat("fr-HT", { dateStyle: "long", timeStyle: "short" }).format(start));
            if (event.location) appendText(card, "p", event.location);
            if (event.department) appendText(card, "p", event.department);
            if (event.description) appendText(card, "p", event.description);
            list.append(card);
        }
        document.querySelector("#eventStatus").textContent =
            events.length ? `${events.length} événement(s) publié(s).` : "Aucun événement publié pour le moment.";
    }

    const GALLERY_AUTOPLAY_DELAY = 5000;
    const galleryPrefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let gallerySlideIndex = 0;
    let galleryAutoplayEnabled = !galleryPrefersReducedMotion;
    let galleryAutoplayTimer = null;
    let galleryHoverPaused = false;
    let galleryFocusPaused = false;

    function updateGalleryAutoplayButton() {
        const button = document.querySelector("#galleryToggleAutoplay");
        if (!button) return;
        button.textContent = galleryAutoplayEnabled ? "Pause" : "Lecture";
        button.setAttribute(
            "aria-label",
            galleryAutoplayEnabled ? "Mettre le carrousel en pause" : "Démarrer le carrousel"
        );
    }

    function scheduleGalleryAutoplay() {
        window.clearTimeout(galleryAutoplayTimer);
        galleryAutoplayTimer = null;
        const slides = document.querySelectorAll("#galleryList .gallery-card");
        if (!galleryAutoplayEnabled || galleryHoverPaused || galleryFocusPaused ||
            document.hidden || slides.length < 2) return;
        galleryAutoplayTimer = window.setTimeout(() => {
            showGallerySlide(gallerySlideIndex + 1);
            scheduleGalleryAutoplay();
        }, GALLERY_AUTOPLAY_DELAY);
    }

    function showGallerySlide(index) {
        const slides = [...document.querySelectorAll("#galleryList .gallery-card")];
        if (!slides.length) return;
        gallerySlideIndex = (index + slides.length) % slides.length;
        slides.forEach((slide, slideIndex) => {
            slide.hidden = slideIndex !== gallerySlideIndex;
        });
        document.querySelector("#gallerySlideStatus").textContent =
            `${gallerySlideIndex + 1} / ${slides.length}`;
    }

    function renderGallery(images) {
        const list = document.querySelector("#galleryList");
        const status = document.querySelector("#galleryStatus");
        list.replaceChildren();
        images.forEach((image, index) => {
            const figure = document.createElement("figure");
            figure.className = "gallery-card";
            figure.setAttribute("role", "group");
            figure.setAttribute("aria-roledescription", "diapositive");
            figure.setAttribute("aria-label", `Visuel ${index + 1} sur ${images.length}`);
            figure.hidden = index !== 0;
            const photo = document.createElement("img");
            photo.src = image.image_url;
            photo.alt = image.title;
            photo.loading = index === 0 ? "eager" : "lazy";
            photo.decoding = "async";
            const caption = document.createElement("figcaption");
            const title = document.createElement("h3");
            title.textContent = image.title;
            caption.append(title);
            if (image.caption) {
                const description = document.createElement("p");
                description.textContent = image.caption;
                caption.append(description);
            }
            figure.append(photo, caption);
            list.append(figure);
        });
        gallerySlideIndex = 0;
        const controls = document.querySelector("#galleryControls");
        controls.hidden = images.length < 2;
        galleryAutoplayEnabled = !galleryPrefersReducedMotion;
        updateGalleryAutoplayButton();
        showGallerySlide(gallerySlideIndex);
        scheduleGalleryAutoplay();
        status.textContent = images.length
            ? `${images.length} visuel(s) des activités de la FPH.`
            : "Les visuels des activités seront bientôt publiés.";
    }

    function renderUsers(users) {
        const list = document.querySelector("#userList");
        list.replaceChildren();
        for (const user of users) {
            const card = document.createElement("article");
            card.className = "data-card";
            appendText(card, "h3", user.full_name);
            appendText(card, "p", `Rôle: ${user.role}`);
            appendText(card, "p", `Email: ${user.email}`);
            if (user.username) appendText(card, "p", `Username: ${user.username}`);
            list.append(card);
        }
        document.querySelector("#adminStatus").textContent = `${users.length} utilisateur(s) trouvé(s) dans la base.`;
    }

    function renderAdminChurches(churches) {
        const list = document.querySelector("#adminChurchList");
        list.replaceChildren();
        for (const church of churches) {
            const card = document.createElement("article");
            card.className = "data-card";
            appendText(card, "h3", church.official_name);
            appendText(card, "p", [church.commune, church.department].filter(Boolean).join(", "));
            appendText(card, "p", `Statut: ${church.validation_status} · Affiliation: ${church.affiliation_status}`);
            if (church.contact_phone) appendText(card, "p", `Tél: ${church.contact_phone}`);
            if (church.contact_email) appendText(card, "p", `Email: ${church.contact_email}`);
            list.append(card);
        }
        document.querySelector("#adminChurchStatus").textContent =
            churches.length ? `${churches.length} église(s) affichée(s).` : "Aucune église trouvée.";
    }

    function renderAdminEvents(events) {
        const list = document.querySelector("#adminEventList");
        list.replaceChildren();
        for (const event of events) {
            const card = document.createElement("article");
            card.className = "data-card";
            appendText(card, "h3", event.title);
            const start = new Date(event.starts_at);
            appendText(card, "p", Number.isNaN(start.getTime())
                ? event.starts_at
                : new Intl.DateTimeFormat("fr-HT", { dateStyle: "long", timeStyle: "short" }).format(start));
            if (event.location) appendText(card, "p", `Lieu: ${event.location}`);
            if (event.department) appendText(card, "p", `Département: ${event.department}`);
            appendText(card, "p", `Statut: ${event.validation_status}`);
            if (event.description) appendText(card, "p", event.description);
            list.append(card);
        }
        document.querySelector("#adminEventStatus").textContent =
            events.length ? `${events.length} événement(s) affiché(s).` : "Aucun événement trouvé.";
    }

    function renderOrganizations(organizations) {
        const list = document.querySelector("#organizationList");
        list.replaceChildren();
        for (const organization of organizations) {
            const card = document.createElement("article");
            card.className = "data-card";
            appendText(card, "h3", organization.name);
            appendText(card, "p", [
                organization.commune,
                organization.department,
                ORG_TYPE_LABELS[organization.org_type] || organization.org_type,
                organization.validation_status,
            ].filter(Boolean).join(" · "));
            const contact = [organization.contact_phone, organization.contact_email].filter(Boolean).join(" · ");
            if (contact) appendText(card, "p", contact);
            list.append(card);
        }

        const first = organizations.length ? organizationOffset + 1 : 0;
        const last = organizationOffset + organizations.length;
        document.querySelector("#organizationStatus").textContent = organizations.length
            ? `Fiches ${first} à ${last} affichées.`
            : "Aucune organisation trouvée.";
        document.querySelector("#organizationPrevious").disabled = organizationOffset === 0;
        document.querySelector("#organizationNext").disabled = organizations.length < organizationPageSize;
    }

    async function loadChurches(query = "") {
        const status = document.querySelector("#churchStatus");
        status.textContent = "Chargement de l'annuaire…";
        try {
            const params = new URLSearchParams(query);
            const result = await publicApi(`/api/churches?${params}`);
            renderChurches(result.data);
            if (result.cached) status.textContent = "Hors ligne — données publiques enregistrées sur cet appareil.";
        } catch (error) {
            status.textContent = error.message;
        }
    }

    async function loadEvents() {
        const status = document.querySelector("#eventStatus");
        status.textContent = "Chargement des événements…";
        try {
            const result = await publicApi("/api/events");
            renderEvents(result.data);
            if (result.cached) status.textContent = "Hors ligne — données publiques enregistrées sur cet appareil.";
        } catch (error) {
            status.textContent = error.message;
        }
    }

    async function loadGallery() {
        const status = document.querySelector("#galleryStatus");
        try {
            const result = await publicApi("/api/gallery");
            renderGallery(result.data);
            if (result.cached) status.textContent = "Hors ligne — liste des visuels enregistrée sur cet appareil.";
        } catch (error) {
            status.textContent = "Le serveur FPH est temporairement indisponible.";
        }
    }

    async function loadUsers() {
        const status = document.querySelector("#adminStatus");
        status.textContent = "Chargement des utilisateurs…";
        try {
            renderUsers(await api("/api/admin/users"));
        } catch (error) {
            status.textContent = error.message;
        }
    }

    async function loadAdminChurches() {
        const status = document.querySelector("#adminChurchStatus");
        status.textContent = "Chargement des églises…";
        const params = new URLSearchParams(new FormData(document.querySelector("#adminChurchSearch")));
        try {
            renderAdminChurches(await api(`/api/admin/churches?${params}`));
        } catch (error) {
            status.textContent = error.message;
        }
    }

    async function loadAdminEvents() {
        const status = document.querySelector("#adminEventStatus");
        status.textContent = "Chargement des événements…";
        const params = new URLSearchParams(new FormData(document.querySelector("#adminEventSearch")));
        try {
            renderAdminEvents(await api(`/api/admin/events?${params}`));
        } catch (error) {
            status.textContent = error.message;
        }
    }

    async function loadOrganizations() {
        const status = document.querySelector("#organizationStatus");
        status.textContent = "Chargement du registre…";
        const params = new URLSearchParams(new FormData(document.querySelector("#organizationSearch")));
        params.set("limit", String(organizationPageSize));
        params.set("offset", String(organizationOffset));
        try {
            renderOrganizations(await api(`/api/organizations?${params}`));
        } catch (error) {
            status.textContent = error.message;
            document.querySelector("#organizationPrevious").disabled = true;
            document.querySelector("#organizationNext").disabled = true;
        }
    }

    loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        setAuthMessage("");
        const submit = loginForm.querySelector("button[type=submit]");
        submit.disabled = true;
        try {
            const result = await api("/api/login", {
                method: "POST",
                body: JSON.stringify({
                    identifier: document.querySelector("#identifier").value.trim(),
                    password: document.querySelector("#password").value,
                }),
            });
            accessToken = result.access_token;
            storeToken(result.access_token);
            showAccount(await api("/api/me"));
        } catch (error) {
            accessToken = null;
            storeToken(null);
            setAuthMessage(error.message);
        } finally {
            submit.disabled = false;
        }
    });

    showLoginButton.addEventListener("click", () => {
        loggedOutActions.hidden = true;
        loginForm.hidden = false;
        showLoginButton.setAttribute("aria-expanded", "true");
        document.querySelector("#identifier").focus();
    });

    logoutButton.addEventListener("click", async () => {
        let logoutError = null;
        try {
            await api("/api/logout", { method: "POST" });
        } catch (error) {
            logoutError = error.message;
        }
        showLoggedOut();
        if (logoutError) {
            setAuthMessage(`Session fermée sur cet appareil, mais la déconnexion du serveur n'a pas été confirmée : ${logoutError}`);
        } else {
            setAuthMessage("Vous êtes déconnecté.", true);
        }
    });

    changePasswordForm.addEventListener("submit", async event => {
        event.preventDefault();
        const submit = changePasswordForm.querySelector("button[type=submit]");
        submit.disabled = true;
        try {
            await api("/api/change-password", {
                method: "POST",
                body: JSON.stringify({
                    current_password: document.querySelector("#currentPassword").value,
                    new_password: document.querySelector("#newPassword").value,
                }),
            });
            changePasswordForm.reset();
            showAccount(await api("/api/me"));
            setAuthMessage("Mot de passe mis à jour.", true);
        } catch (error) {
            setAuthMessage(error.message);
        } finally {
            submit.disabled = false;
        }
    });

    document.querySelector("#churchSearch").addEventListener("submit", event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        loadChurches({ q: form.get("q"), department: form.get("department") });
    });

    document.querySelector("#adminChurchSearch").addEventListener("submit", event => {
        event.preventDefault();
        loadAdminChurches();
    });
    document.querySelector("#adminEventSearch").addEventListener("submit", event => {
        event.preventDefault();
        loadAdminEvents();
    });
    document.querySelector("#organizationSearch").addEventListener("submit", event => {
        event.preventDefault();
        organizationOffset = 0;
        loadOrganizations();
    });
    document.querySelector("#organizationPrevious").addEventListener("click", () => {
        organizationOffset = Math.max(0, organizationOffset - organizationPageSize);
        loadOrganizations();
    });
    document.querySelector("#organizationNext").addEventListener("click", () => {
        organizationOffset += organizationPageSize;
        loadOrganizations();
    });
    document.querySelector("#galleryPrevious")?.addEventListener("click", () => {
        showGallerySlide(gallerySlideIndex - 1);
        scheduleGalleryAutoplay();
    });
    document.querySelector("#galleryNext")?.addEventListener("click", () => {
        showGallerySlide(gallerySlideIndex + 1);
        scheduleGalleryAutoplay();
    });
    document.querySelector("#galleryToggleAutoplay")?.addEventListener("click", () => {
        galleryAutoplayEnabled = !galleryAutoplayEnabled;
        updateGalleryAutoplayButton();
        scheduleGalleryAutoplay();
    });
    const galleryCarousel = document.querySelector(".gallery-carousel");
    if (galleryCarousel) {
        galleryCarousel.addEventListener("mouseenter", () => {
            galleryHoverPaused = true;
            scheduleGalleryAutoplay();
        });
        galleryCarousel.addEventListener("mouseleave", () => {
            galleryHoverPaused = false;
            scheduleGalleryAutoplay();
        });
        galleryCarousel.addEventListener("focusin", () => {
            galleryFocusPaused = true;
            scheduleGalleryAutoplay();
        });
        galleryCarousel.addEventListener("focusout", event => {
            if (!galleryCarousel.contains(event.relatedTarget)) {
                galleryFocusPaused = false;
                scheduleGalleryAutoplay();
            }
        });
    }
    document.addEventListener("visibilitychange", scheduleGalleryAutoplay);

    function updateConnection() {
        const online = navigator.onLine;
        const status = document.querySelector("#connectionStatus");
        if (status) {
            status.textContent = online ? "En ligne" : "Hors ligne";
            status.classList.toggle("offline", !online);
        }
        const offlineNotice = document.querySelector("#offlineNotice");
        if (offlineNotice) offlineNotice.hidden = online;
    }
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    updateConnection();
    loadEvents();
    loadGallery();

    if (accessToken) {
        api("/api/me").then(showAccount).catch(() => showLoggedOut());
    }

    if ("serviceWorker" in navigator) {
        window.addEventListener("load", () => {
            navigator.serviceWorker.register("/service-worker.js").catch(error => {
                console.error("Service worker registration failed.", error);
            });
        });
    }
})();
