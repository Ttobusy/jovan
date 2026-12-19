(function () {
  "use strict";

  function initializeReveals() {
    var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var targets = Array.from(document.querySelectorAll("[data-reveal]"));
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    targets.forEach(function (target) {
      target.classList.add("mkt-will-reveal");
      var items = target.querySelectorAll(".mkt-trust article, .mkt-friction-list li, .mkt-feature-card, .mkt-story-card, .mkt-fit-grid article");
      Array.from(items).forEach(function (item, index) {
        item.classList.add("mkt-reveal-item");
        item.style.setProperty("--mkt-reveal-delay", (index % 4) * 90 + "ms");
      });
    });
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("mkt-revealed");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -35px 0px" });
    targets.forEach(function (target) {
      observer.observe(target);
    });
  }

  function initializeScrollEffects() {
    var home = document.querySelector(".marketing-home");
    var progress = document.querySelector(".mkt-scroll-progress");
    var heroVisual = document.querySelector(".mkt-hero-visual");
    var stagePage = document.querySelector(".mkt-stage-page");
    if (!home || !progress) return;
    var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var scheduled = false;

    function update() {
      var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var pageProgress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      progress.style.setProperty("--mkt-scroll-progress", pageProgress);
      if (heroVisual && !reduceMotion) {
        var heroShift = Math.min(34, window.scrollY * 0.055);
        heroVisual.style.setProperty("--mkt-hero-shift", heroShift + "px");
      }
      if (stagePage && !reduceMotion) {
        var heroHeight = document.querySelector(".mkt-hero").offsetHeight || 670;
        var pictureProgress = Math.min(1, Math.max(0, window.scrollY / heroHeight));
        stagePage.style.setProperty("--mkt-picture-offset", (-58 * pictureProgress) + "px");
      }
      scheduled = false;
    }

    function requestUpdate() {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(update);
    }

    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    update();
  }

  function initializeStickyCta() {
    var sticky = document.querySelector("[data-sticky-cta]");
    var trigger = document.querySelector("[data-sticky-trigger]");
    if (!sticky || !trigger) return;
    if (!("IntersectionObserver" in window)) {
      sticky.classList.add("is-visible");
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      sticky.classList.toggle("is-visible", !entries[0].isIntersecting);
    }, { threshold: 0.05 });
    observer.observe(trigger);
  }

  function initializeStoreCarousel() {
    var viewport = document.getElementById("home-store-viewport");
    var grid = document.getElementById("market-grid");
    var previous = document.querySelector("[data-carousel-prev]");
    var next = document.querySelector("[data-carousel-next]");
    if (!viewport || !grid || !previous || !next) return;

    function updateControls() {
      var hasOverflow = viewport.scrollWidth > viewport.clientWidth + 2;
      previous.disabled = !hasOverflow || viewport.scrollLeft <= 1;
      next.disabled = !hasOverflow || viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 1;
    }

    function move(direction) {
      var firstCard = grid.querySelector(".home-store-card");
      var amount = firstCard ? firstCard.getBoundingClientRect().width + 14 : viewport.clientWidth * 0.8;
      var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      viewport.scrollBy({ left: direction * amount, behavior: reduceMotion ? "auto" : "smooth" });
    }

    previous.addEventListener("click", function () { move(-1); });
    next.addEventListener("click", function () { move(1); });
    viewport.addEventListener("scroll", updateControls, { passive: true });
    window.addEventListener("resize", updateControls);
    if ("MutationObserver" in window) {
      new MutationObserver(updateControls).observe(grid, { childList: true });
    }
    updateControls();
  }

  initializeReveals();
  initializeScrollEffects();
  initializeStickyCta();
  initializeStoreCarousel();
})();
