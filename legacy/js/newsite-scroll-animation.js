/* ==========================================================================
   JOVAN — Scroll-down animation system
   Dependency-free. Motion is ON unless html[data-motion="off"].
   ========================================================================== */
(function () {
  "use strict";

  var root = document.documentElement;
  var rafId = null;
  var revealObserver = null;

  function motionOff() { return root.getAttribute("data-motion") === "off"; }

  /* ----------------------------------------------------------------------
     1. Reveal on scroll
     ---------------------------------------------------------------------- */
  var revealTargets = Array.prototype.slice.call(
    document.querySelectorAll("[data-reveal], [data-reveal-stagger]")
  );

  function prepareReveal(el) {
    if (el.getAttribute("data-reveal-duration")) {
      el.style.setProperty("--reveal-duration", el.getAttribute("data-reveal-duration") + "ms");
    }
    if (el.hasAttribute("data-reveal-stagger")) {
      var step = parseInt(el.getAttribute("data-stagger-step") || "70", 10);
      var start = parseInt(el.getAttribute("data-stagger-start") || "0", 10);
      Array.prototype.forEach.call(el.children, function (child, i) {
        child.style.setProperty("--stagger-delay", (start + i * step) + "ms");
      });
    }
  }

  revealTargets.forEach(prepareReveal);

  function showAll() {
    revealTargets.forEach(function (el) { el.classList.add("is-visible"); });
  }

  function initReveals() {
    if (revealObserver) { revealObserver.disconnect(); revealObserver = null; }
    if (motionOff() || !("IntersectionObserver" in window)) { showAll(); return; }

    revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var delay = el.getAttribute("data-delay");
        if (delay) el.style.setProperty("--reveal-delay", delay + "ms");
        el.classList.add("is-visible");
        revealObserver.unobserve(el);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -60px 0px" });

    revealTargets.forEach(function (el) { revealObserver.observe(el); });
  }

  initReveals();

  /* ----------------------------------------------------------------------
     2. Scroll progress bar
     ---------------------------------------------------------------------- */
  var progress = document.querySelector(".scroll-progress");
  if (!progress) {
    progress = document.createElement("div");
    progress.className = "scroll-progress";
    progress.setAttribute("aria-hidden", "true");
    root.appendChild(progress);
  }

  /* ----------------------------------------------------------------------
     3. Back-to-top button
     ---------------------------------------------------------------------- */
  var toTop = document.querySelector(".back-to-top");
  if (!toTop) {
    toTop = document.createElement("button");
    toTop.type = "button";
    toTop.className = "back-to-top";
    toTop.setAttribute("aria-label", "Back to top");
    toTop.textContent = "↑";
    document.body.appendChild(toTop);
  }
  toTop.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: motionOff() ? "auto" : "smooth" });
  });

  /* ----------------------------------------------------------------------
     4. Hero scroll cue
     ---------------------------------------------------------------------- */
  function addScrollCue(hero) {
    if (!hero || hero.querySelector(".scroll-cue")) return;
    var cue = document.createElement("button");
    cue.type = "button";
    cue.className = "scroll-cue";
    cue.setAttribute("aria-label", "Scroll down to next section");
    cue.innerHTML =
      '<span class="halo" aria-hidden="true"></span>' +
      '<span class="label">Scroll down</span>' +
      '<span class="mouse" aria-hidden="true"></span>' +
      '<span class="arrow" aria-hidden="true">↓</span>';
    cue.addEventListener("click", function () {
      var target = document.querySelector(hero.getAttribute("data-scroll-target")) || hero.nextElementSibling;
      if (!target) return;
      var header = document.querySelector(".site-header");
      var offset = header ? header.offsetHeight + 12 : 12;
      var y = target.getBoundingClientRect().top + window.pageYOffset - offset;
      window.scrollTo({ top: y, behavior: motionOff() ? "auto" : "smooth" });
    });
    hero.appendChild(cue);
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-scroll-cue], .hero, .page-hero"), addScrollCue);

  /* ----------------------------------------------------------------------
     5. Parallax (scroll-linked)
     ---------------------------------------------------------------------- */
  var parallaxEls = Array.prototype.slice.call(document.querySelectorAll("[data-parallax]"));
  function updateParallax() {
    if (motionOff()) return;
    var vh = window.innerHeight;
    parallaxEls.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      if (rect.bottom < -120 || rect.top > vh + 120) return;
      var speed = parseFloat(el.getAttribute("data-parallax-speed") || "0.12");
      var offset = (rect.top + rect.height / 2 - vh / 2) * -speed;
      el.style.transform = "translate3d(0," + offset.toFixed(1) + "px,0)";
    });
  }

  /* ----------------------------------------------------------------------
     6. Master scroll handler
     ---------------------------------------------------------------------- */
  function onScroll() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(function () {
      var doc = document.documentElement;
      var scrollTop = window.pageYOffset || doc.scrollTop;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      progress.style.transform = "scaleX(" + Math.min(1, Math.max(0, scrollTop / max)).toFixed(4) + ")";

      var header = document.querySelector(".site-header");
      if (header) header.classList.toggle("is-compact", scrollTop > 24);
      toTop.classList.toggle("is-visible", scrollTop > 600);

      updateParallax();
      rafId = null;
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  /* ----------------------------------------------------------------------
     7. Smooth in-page anchors
     ---------------------------------------------------------------------- */
  document.addEventListener("click", function (e) {
    var link = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!link) return;
    var id = link.getAttribute("href").slice(1);
    if (!id) return;
    var target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    var header = document.querySelector(".site-header");
    var offset = header ? header.offsetHeight + 12 : 12;
    var y = target.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo({ top: y, behavior: motionOff() ? "auto" : "smooth" });
    if (history.replaceState) history.replaceState(null, "", "#" + id);
  });

  /* ----------------------------------------------------------------------
     Public API
     ---------------------------------------------------------------------- */
  window.JovanScroll = {
    getMotion: function () { return !motionOff(); },
    setMotion: function (on) {
      root.setAttribute("data-motion", on ? "on" : "off");
      try { localStorage.setItem("jovan-motion", on ? "on" : "off"); } catch (e) {}
      if (!on) {
        showAll();
        revealTargets.forEach(function (el) { el.style.transform = ""; el.style.opacity = ""; });
      } else {
        revealTargets.forEach(function (el) { el.classList.remove("is-visible"); });
        initReveals();
        if (window.JovanAnimations) window.JovanAnimations.replay();
      }
      onScroll();
    },
    replayReveals: function () {
      revealTargets.forEach(function (el) { el.classList.remove("is-visible"); });
      initReveals();
      if (revealObserver) {
        // Re-observe elements already in view so they animate again.
        revealTargets.forEach(function (el) { revealObserver.unobserve(el); revealObserver.observe(el); });
      } else { showAll(); }
    },
    refresh: function () {
      var added = Array.prototype.slice.call(
        document.querySelectorAll("[data-reveal]:not(.is-visible), [data-reveal-stagger]:not(.is-visible)")
      );
      added.forEach(function (el) {
        prepareReveal(el);
        if (revealObserver) revealObserver.observe(el);
        else el.classList.add("is-visible");
      });
      parallaxEls = Array.prototype.slice.call(document.querySelectorAll("[data-parallax]"));
      onScroll();
    }
  };
})();
