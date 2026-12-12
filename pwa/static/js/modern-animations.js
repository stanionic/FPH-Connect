/* =========================================================
   FPH CONNECT — ANIMATIONS JS
   Barre de navigation, révélation, stagger, ripple
   ========================================================= */

document.addEventListener("DOMContentLoaded", () => {
  // 1. Barre de progression de défilement + classe sticky sur le header
  const progressBar = document.createElement("div");
  progressBar.id = "fph-scroll-progress";
  document.body.prepend(progressBar);

  // Cible le header PWA (.site-header) ou le prototype (.fph-navbar)
  const navbar = document.querySelector(".site-header, .fph-navbar");

  window.addEventListener("scroll", () => {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const scrollPercent = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    progressBar.style.width = `${scrollPercent}%`;

    if (navbar) {
      navbar.classList.toggle("scrolled", scrollTop > 30);
    }
  }, { passive: true });

  // 2. Révélation fluide des sections et cartes au défilement
  const revealTargets = document.querySelectorAll(
    "section, .card, .content-section, .panel, .data-card, .member-card, form"
  );
  revealTargets.forEach((el) => el.classList.add("fph-reveal"));

  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("fph-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.06, rootMargin: "0px 0px -20px 0px" }
  );

  revealTargets.forEach((el) => revealObserver.observe(el));

  // 3. Apparition en cascade (stagger) des cartes du Comité Exécutif
  //    et des cartes data générales
  const staggerCards = document.querySelectorAll(".member-card, .data-card");
  staggerCards.forEach((card, index) => {
    card.style.opacity = "0";
    card.style.transform = "translateY(16px)";
    setTimeout(() => {
      card.style.transition =
        "opacity 0.45s ease, transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1), " +
        "box-shadow 0.3s ease, border-color 0.3s ease";
      card.style.opacity = "1";
      card.style.transform = "translateY(0)";
    }, 80 + index * 50);
  });

  // 4. Effet d'onde (Ripple) au clic sur tous les boutons
  //    Évite les boutons des galeries et dialogues car ils ont leur propre gestion
  const buttons = document.querySelectorAll(
    "button:not(.gallery-controls button), .btn, a[role='button'], input[type='submit']"
  );

  buttons.forEach((btn) => {
    // S'assurer que position:relative est appliqué pour le ripple absolu
    const computed = window.getComputedStyle(btn);
    if (computed.position === "static") {
      btn.style.position = "relative";
    }

    btn.addEventListener("click", function (e) {
      const rect = this.getBoundingClientRect();
      const ripple = document.createElement("span");
      const size = Math.max(rect.width, rect.height);
      const x = e.clientX - rect.left - size / 2;
      const y = e.clientY - rect.top - size / 2;

      Object.assign(ripple.style, {
        position: "absolute",
        width: `${size}px`,
        height: `${size}px`,
        left: `${x}px`,
        top: `${y}px`,
        background: "rgba(255, 255, 255, 0.45)",
        borderRadius: "50%",
        transform: "scale(0)",
        pointerEvents: "none",
        transition: "transform 0.55s ease-out, opacity 0.55s ease-out",
        overflow: "hidden",
      });

      this.appendChild(ripple);

      requestAnimationFrame(() => {
        ripple.style.transform = "scale(2.6)";
        ripple.style.opacity = "0";
      });

      setTimeout(() => ripple.remove(), 600);
    });
  });
});
