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
    const authMessage = document.querySelector("#authMessage");
    const accountDetails = document.querySelector("#accountDetails");
    const logoutButton = document.querySelector("#logoutButton");
    const changePasswordForm = document.querySelector("#changePasswordForm");
    const adminSection = document.querySelector("#adminSection");
    const adminChurchSection = document.querySelector("#adminChurchSection");
    const adminEventSection = document.querySelector("#adminEventSection");
    const organizationSection = document.querySelector("#organizationSection");
    const organizationPageSize = 100;
    let organizationOffset = 0;

    const kivyLaunchButton = document.querySelector("#kivyLaunch");
    // Hide button if no KIVY_API_URL configured
    if (!kivyLaunchButton.dataset.kivyApiUrl) {
        kivyLaunchButton.style.display = "none";
    }
    const kivyLaunchDialog = document.querySelector("#kivyLaunchDialog");
    const kivyLaunchClose = document.querySelector("#kivyLaunchClose");
    let kivyLaunchTimer = null;

    function cancelKivyLaunchFallback() {
        window.clearTimeout(kivyLaunchTimer);
        kivyLaunchTimer = null;
    }

    function showKivyLaunchHelp() {
        if (!kivyLaunchDialog) return;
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
        kivyLaunchButton.addEventListener("click", () => {
            const launchUrl = new URL("fph-connect://launch");
            if (kivyLaunchButton.dataset.kivyApiUrl) {
                launchUrl.searchParams.set("api", kivyLaunchButton.dataset.kivyApiUrl);
            }
            cancelKivyLaunchFallback();
            try {
                window.location.href = launchUrl.toString();
            } catch {
                showKivyLaunchHelp();
                return;
            }
            kivyLaunchTimer = window.setTimeout(() => {
                if (!document.hidden) showKivyLaunchHelp();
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
        organizationSection.hidden = false;
        organizationOffset = 0;
        loadOrganizations();
    }

    function showLoggedOut() {
        accessToken = null;
        storeToken(null);
        loginForm.hidden = false;
        accountDetails.hidden = true;
        logoutButton.hidden = true;
        changePasswordForm.hidden = true;
        changePasswordForm.reset();
        document.querySelector("#accountHeading").textContent = "Connexion";
        document.querySelector("#password").value = "";
        adminSection.hidden = true;
        adminChurchSection.hidden = true;
        adminEventSection.hidden = true;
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

    function updateConnection() {
        const online = navigator.onLine;
        document.querySelector("#connectionStatus").textContent = online ? "En ligne" : "Hors ligne";
        document.querySelector("#connectionStatus").classList.toggle("offline", !online);
        document.querySelector("#offlineNotice").hidden = online;
    }
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    updateConnection();
    loadChurches();
    loadEvents();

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
