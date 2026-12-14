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
    const executiveAdministrationButton = document.querySelector("#executiveAdministrationButton");
    const executiveTable = document.querySelector("#executiveTable");
    if (executiveAdministrationButton && executiveTable) {
        executiveAdministrationButton.addEventListener("click", () => {
            const willDisplay = executiveTable.hidden;
            executiveTable.hidden = !willDisplay;
            executiveAdministrationButton.setAttribute("aria-expanded", String(willDisplay));
            if (willDisplay) {
                executiveTable.scrollIntoView({ behavior: "smooth", block: "start" });
                executiveTable.focus({ preventScroll: true });
            }
        });
    }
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
    const kivyLaunchActions = document.querySelector("#kivyLaunchActions");
    const kivyIOSNotice = document.querySelector("#kivyIOSNotice");
    const kivyAndroidDownload = document.querySelector("#kivyAndroidDownload");
    const kivyWindowsDownload = document.querySelector("#kivyWindowsDownload");
    const pwaInstallDialog = document.querySelector("#pwaInstallDialog");
    const pwaInstallMessage = document.querySelector("#pwaInstallMessage");
    const pwaInstallConfirm = document.querySelector("#pwaInstallConfirm");
    const pwaInstallClose = document.querySelector("#pwaInstallClose");
    let deferredPwaPrompt = null;
    let kivyLaunchTimer = null;

    function openDialog(dialog) {
        if (!dialog || dialog.open) return;
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
    }

    function closeDialog(dialog) {
        if (!dialog) return;
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
    }

    function openPwaInstallPopup() {
        if (!pwaInstallDialog) return;
        if (pwaInstallConfirm) pwaInstallConfirm.hidden = !deferredPwaPrompt;
        openDialog(pwaInstallDialog);
    }

    document.querySelectorAll(".pwa-install-trigger").forEach(button => {
        button.addEventListener("click", openPwaInstallPopup);
    });
    if (pwaInstallClose) pwaInstallClose.addEventListener("click", () => closeDialog(pwaInstallDialog));
    if (pwaInstallConfirm) {
        pwaInstallConfirm.addEventListener("click", async () => {
            if (!deferredPwaPrompt) return;
            deferredPwaPrompt.prompt();
            const choice = await deferredPwaPrompt.userChoice.catch(() => null);
            deferredPwaPrompt = null;
            pwaInstallConfirm.hidden = true;
            if (pwaInstallMessage && choice && choice.outcome === "accepted") {
                pwaInstallMessage.textContent = "Installation de la PWA lancée sur votre appareil.";
            }
        });
    }
    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        deferredPwaPrompt = event;
        if (pwaInstallConfirm) pwaInstallConfirm.hidden = false;
        try {
            const isStandalone = window.matchMedia("(display-mode: standalone)").matches;
            if (!isStandalone && !sessionStorage.getItem("fph_pwa_prompt_seen")) {
                sessionStorage.setItem("fph_pwa_prompt_seen", "1");
                openPwaInstallPopup();
            }
        } catch { /* stockage indisponible */ }
    });

    async function downloadKivyApplication(button) {
        if (!accessToken) {
            showKivyLaunchHelp("Accès refusé : connectez-vous avec un compte autorisé par un SuperAdmin.", { accessDenied: true });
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
            showKivyLaunchHelp(error.message || "Le téléchargement a échoué.", { accessDenied: true });
        }
    }

    document.querySelectorAll(".app-download-button").forEach(button => {
        button.addEventListener("click", () => downloadKivyApplication(button));
    });

    function cancelKivyLaunchFallback() {
        window.clearTimeout(kivyLaunchTimer);
        kivyLaunchTimer = null;
    }

    function showKivyLaunchHelp(message, options = {}) {
        const { isIOS = false, accessDenied = false } = typeof options === "boolean" ? { isIOS: options } : options;
        if (!kivyLaunchDialog) return;
        if (kivyLaunchMessage) kivyLaunchMessage.textContent = message;
        if (kivyLaunchActions) kivyLaunchActions.hidden = accessDenied || isIOS;
        if (kivyIOSNotice) kivyIOSNotice.hidden = accessDenied || !isIOS;
        if (kivyAndroidDownload) kivyAndroidDownload.hidden = accessDenied || isIOS;
        if (kivyWindowsDownload) kivyWindowsDownload.hidden = accessDenied || isIOS;
        openDialog(kivyLaunchDialog);
    }

    function closeKivyLaunchHelp() {
        closeDialog(kivyLaunchDialog);
    }

    async function verifyServerAccess(token) {
        try {
            const response = await fetch("/api/server-access", {
                headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
                cache: "no-store",
            });
            const data = await response.json().catch(() => null);
            return { ok: response.ok, detail: data?.detail || "Accès réservé au personnel affecté à la FPH et validé par un SuperAdmin." };
        } catch {
            return { ok: false, detail: "Impossible de vérifier votre autorisation d'accès au serveur." };
        }
    }

    if (kivyLaunchButton) {
        kivyLaunchButton.addEventListener("click", async () => {
            const token = readStoredToken() || accessToken;
            if (!token) {
                showKivyLaunchHelp(
                    "Accès refusé : seul le personnel affecté à la FPH et validé par un SuperAdmin peut accéder à ce serveur.",
                    { accessDenied: true }
                );
                return;
            }
            const userAgent = navigator.userAgent || "";
            const isIOS = /iPad|iPhone|iPod/i.test(userAgent)
                || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
            if (/Android/i.test(userAgent)) {
                const check = await verifyServerAccess(token);
                if (!check.ok) {
                    showKivyLaunchHelp(check.detail, { accessDenied: true });
                    return;
                }
                showKivyLaunchHelp(
                    "Déploiement de l'application Kivy sur Android : téléchargement de l'APK. Autorisez ensuite l'installation depuis le fichier téléchargé.",
                    { deploy: true }
                );
                downloadKivyApplication(kivyAndroidDownload);
                return;
            }
            if (isIOS) {
                const check = await verifyServerAccess(token);
                if (!check.ok) {
                    showKivyLaunchHelp(check.detail, { accessDenied: true });
                    return;
                }
                showKivyLaunchHelp(
                    "L'installation native iPhone/iPad est reportée. Utilisez la PWA depuis l'écran d'accueil.",
                    { isIOS: true }
                );
                return;
            }
            cancelKivyLaunchFallback();
            // Bureau : le serveur local peut lancer directement le client Kivy.
            try {
                const localLaunch = await fetch("/api/kivy/launch", {
                    method: "POST",
                    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
                    cache: "no-store",
                });
                const payload = await localLaunch.json().catch(() => null);
                if (localLaunch.status === 401 || localLaunch.status === 403) {
                    showKivyLaunchHelp(
                        payload?.detail || "Accès refusé : seul le personnel affecté à la FPH et validé par un SuperAdmin peut accéder à ce serveur.",
                        { accessDenied: true }
                    );
                    return;
                }
                if (localLaunch.ok && payload && payload.launched) return;
            } catch { /* PWA distante : le lancement local est impossible */ }

            const check = await verifyServerAccess(token);
            if (!check.ok) {
                showKivyLaunchHelp(check.detail, { accessDenied: true });
                return;
            }

            const isWindows = /Windows/i.test(userAgent);
            if (!isWindows) {
                // Pas de paquet Kivy natif pour cet OS : proposer la version Windows.
                showKivyLaunchHelp(
                    "Déployez l'application Kivy sur un poste Windows : téléchargez l'archive, décompressez-la puis lancez FPHConnect.exe.",
                    { deploy: true }
                );
                return;
            }

            // Windows : ouvrir le client s'il est déjà installé (protocole fph-connect://).
            // S'il ne répond pas, déployer l'application en la téléchargeant automatiquement.
            const launchUrl = new URL("fph-connect://launch");
            if (kivyLaunchButton.dataset.kivyApiUrl) {
                launchUrl.searchParams.set("api", kivyLaunchButton.dataset.kivyApiUrl);
            }
            try {
                window.location.href = launchUrl.toString();
            } catch { /* le téléchargement ci-dessous prend le relais */ }
            kivyLaunchTimer = window.setTimeout(() => {
                if (document.hidden) return;
                showKivyLaunchHelp(
                    "Déploiement de l'application Kivy : téléchargement de la version Windows lancé. Décompressez l'archive, puis lancez FPHConnect.exe.",
                    { deploy: true }
                );
                downloadKivyApplication(kivyWindowsDownload);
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

    function isGalleryVideo(item) {
        return (typeof item?.mime === "string" && item.mime.startsWith("video/"))
            || item?.media_type === "video";
    }

    function configureAutoplayVideo(video, { loop = false } = {}) {
        video.muted = true;
        video.defaultMuted = true;
        video.playsInline = true;
        video.setAttribute("muted", "");
        video.setAttribute("playsinline", "");
        video.controls = true;
        video.autoplay = !galleryPrefersReducedMotion;
        video.loop = loop;
    }

    function playVideoSafely(video) {
        if (!video) return;
        video.muted = true;
        const promise = video.play();
        if (promise && typeof promise.catch === "function") {
            promise.catch(() => {});
        }
    }

    function syncGalleryMediaPlayback() {
        const slides = [...document.querySelectorAll("#galleryList .gallery-card")];
        slides.forEach((slide, slideIndex) => {
            const video = slide.querySelector("video");
            if (!video) return;
            const isActive = slideIndex === gallerySlideIndex;
            if (!isActive || !galleryAutoplayEnabled || document.hidden) {
                video.pause();
                if (!isActive) video.currentTime = 0;
                return;
            }
            playVideoSafely(video);
        });
    }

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
        const activeVideo = slides[gallerySlideIndex]?.querySelector("video");
        if (activeVideo && !activeVideo.error && !activeVideo.ended) return;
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
        syncGalleryMediaPlayback();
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
            let media;
            if (isGalleryVideo(image)) {
                figure.classList.add("gallery-card--video");
                media = document.createElement("video");
                media.src = image.image_url;
                media.preload = index === 0 ? "auto" : "metadata";
                media.setAttribute("aria-label", image.title);
                configureAutoplayVideo(media, { loop: images.length === 1 });
                media.addEventListener("ended", () => {
                    if (!galleryAutoplayEnabled || galleryHoverPaused || galleryFocusPaused ||
                        document.hidden || images.length < 2) return;
                    showGallerySlide(gallerySlideIndex + 1);
                    scheduleGalleryAutoplay();
                });
                media.addEventListener("error", () => {
                    const slides = document.querySelectorAll("#galleryList .gallery-card");
                    if (slides[gallerySlideIndex] === figure) scheduleGalleryAutoplay();
                });
            } else {
                media = document.createElement("img");
                media.src = image.image_url;
                media.alt = image.title;
                media.loading = index === 0 ? "eager" : "lazy";
                media.decoding = "async";
            }
            const caption = document.createElement("figcaption");
            const title = document.createElement("h3");
            title.textContent = image.title;
            caption.append(title);
            if (image.caption) {
                const description = document.createElement("p");
                description.textContent = image.caption;
                caption.append(description);
            }
            figure.append(media, caption);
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
        syncGalleryMediaPlayback();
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
    document.addEventListener("visibilitychange", () => {
        syncGalleryMediaPlayback();
        scheduleGalleryAutoplay();
        document.querySelectorAll("video[autoplay], video[data-autoplay]").forEach(video => {
            if (video.closest("#galleryList")) return;
            if (document.hidden) video.pause();
            else if (!galleryPrefersReducedMotion) playVideoSafely(video);
        });
    });
    document.querySelectorAll("video[autoplay], video[data-autoplay]").forEach(video => {
        if (video.closest("#galleryList")) return;
        configureAutoplayVideo(video, { loop: video.hasAttribute("loop") });
        if (!galleryPrefersReducedMotion && !document.hidden) playVideoSafely(video);
    });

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
