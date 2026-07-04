(function () {
  "use strict";

  /* ─────────────────────────────────────────────
     Year
     ───────────────────────────────────────────── */
  var yearEl = document.getElementById("year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  /* ─────────────────────────────────────────────
     Mobile nav toggle
     ───────────────────────────────────────────── */
  var nav = document.getElementById("site-nav");
  var toggle = document.querySelector(".nav-toggle");

  if (nav && toggle) {
    function setOpen(open) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      nav.classList.toggle("is-open", open);
    }

    toggle.addEventListener("click", function () {
      setOpen(!nav.classList.contains("is-open"));
    });

    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        setOpen(false);
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setOpen(false);
    });
  }

  /* ─────────────────────────────────────────────
     Scroll Reveal (Intersection Observer)
     ───────────────────────────────────────────── */
  var revealEls = document.querySelectorAll(".reveal");

  if (revealEls.length) {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.15,
        rootMargin: "0px 0px -40px 0px",
      }
    );

    revealEls.forEach(function (el) {
      revealObserver.observe(el);
    });
  }

  /* ─────────────────────────────────────────────
     Staggered card reveal delay support
     ───────────────────────────────────────────── */
  document.querySelectorAll(".reveal").forEach(function (el) {
    var delay = el.style.getPropertyValue("--reveal-delay") || "0s";
    el.style.transitionDelay = delay;
  });

  /* ─────────────────────────────────────────────
     Smooth scroll for anchor links
     ───────────────────────────────────────────── */
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener("click", function (e) {
      var targetId = anchor.getAttribute("href");
      if (targetId === "#") return;
      var target = document.querySelector(targetId);
      if (target) {
        e.preventDefault();
        var headerOffset = 80;
        var targetPos = target.getBoundingClientRect().top + window.scrollY - headerOffset;
        window.scrollTo({
          top: targetPos,
          behavior: "smooth",
        });
      }
    });
  });

  /* ─────────────────────────────────────────────
     FAQ open/close helper
     ───────────────────────────────────────────── */
  document.querySelectorAll(".faq-item").forEach(function (item) {
    item.addEventListener("toggle", function () {
      item.setAttribute("data-open", item.open ? "true" : "false");
    });
  });

  /* ─────────────────────────────────────────────
     Initial check for elements in view on load
     ───────────────────────────────────────────── */
  setTimeout(function () {
    window.dispatchEvent(new Event("scroll"));
  }, 100);
})();