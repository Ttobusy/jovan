/* ==========================================================================
   JOVAN — New Website / shared UI behaviour
   ========================================================================== */
(function () {
  "use strict";

  var body = document.body;

  /* ---------- Mobile navigation ---------- */
  var menuToggle = document.querySelector(".menu-toggle");
  var mainNav = document.querySelector(".main-nav");
  if (menuToggle && mainNav) {
    menuToggle.addEventListener("click", function () {
      var open = mainNav.classList.toggle("is-open");
      body.classList.toggle("menu-open", open);
      menuToggle.setAttribute("aria-expanded", String(open));
      menuToggle.textContent = open ? "×" : "☰";
    });
    mainNav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") {
        mainNav.classList.remove("is-open");
        body.classList.remove("menu-open");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.textContent = "☰";
      }
    });
  }

  /* ---------- Theme toggle (persisted) ---------- */
  var themeToggle = document.querySelector(".theme-toggle");
  var savedTheme = null;
  try { savedTheme = localStorage.getItem("jovan-theme"); } catch (e) {}
  if (savedTheme) document.documentElement.setAttribute("data-theme", savedTheme);

  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("jovan-theme", next); } catch (e) {}
      themeToggle.textContent = next === "dark" ? "☀" : "☾";
    });
    themeToggle.textContent = document.documentElement.getAttribute("data-theme") === "dark" ? "☀" : "☾";
  }

  /* ---------- Motion toggle (persisted) ---------- */
  var motionToggle = document.querySelector(".motion-toggle");
  function updateMotionToggle() {
    if (!motionToggle) return;
    var motionOn = document.documentElement.getAttribute("data-motion") !== "off";
    motionToggle.setAttribute("aria-pressed", String(motionOn));
    motionToggle.setAttribute("aria-label", motionOn ? "Turn motion off" : "Turn motion on");
    motionToggle.textContent = motionOn ? "✦" : "◇";
  }
  if (motionToggle) {
    motionToggle.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-motion") === "off";
      if (window.JovanScroll) window.JovanScroll.setMotion(next);
      else document.documentElement.setAttribute("data-motion", next ? "on" : "off");
      updateMotionToggle();
    });
    updateMotionToggle();
  }

  /* ---------- Mark current nav item ---------- */
  var here = location.pathname.split("/").pop() || "index.html";
  Array.prototype.forEach.call(document.querySelectorAll(".main-nav a"), function (a) {
    if (a.getAttribute("href") === here) a.setAttribute("aria-current", "page");
  });

  /* ---------- Demo toast ---------- */
  var toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  }
  var toastTimer;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("is-visible"); }, 3200);
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-demo]"), function (el) {
    el.addEventListener("click", function (e) {
      e.preventDefault();
      showToast(el.getAttribute("data-demo") || "This is a demo page — no action was sent.");
    });
  });

  /* ---------- Marketplace filters ---------- */
  var categoryButtons = document.querySelectorAll(".category-links button");
  var searchBox = document.querySelector(".search-box input");
  var storeCards = document.querySelectorAll(".store-card");
  var emptyState = document.querySelector(".directory-empty");
  var resultCount = document.querySelector(".result-count");

  function filterStores() {
    var category = document.querySelector(".category-links button.active");
    category = category ? category.getAttribute("data-category") : "all";
    var query = searchBox ? searchBox.value.trim().toLowerCase() : "";
    var visible = 0;

    Array.prototype.forEach.call(storeCards, function (card) {
      var matchCat = category === "all" || card.getAttribute("data-category") === category;
      var matchText = !query || card.textContent.toLowerCase().indexOf(query) !== -1;
      var show = matchCat && matchText;
      card.classList.toggle("hidden", !show);
      if (show) visible++;
    });

    if (emptyState) emptyState.classList.toggle("hidden", visible !== 0);
    if (resultCount) resultCount.textContent = visible + (visible === 1 ? " store" : " stores");
    if (window.JovanScroll) window.JovanScroll.refresh();
  }

  Array.prototype.forEach.call(categoryButtons, function (btn) {
    btn.addEventListener("click", function () {
      Array.prototype.forEach.call(categoryButtons, function (b) { b.classList.remove("active"); });
      btn.classList.add("active");
      filterStores();
    });
  });
  if (searchBox) searchBox.addEventListener("input", filterStores);

  /* ---------- Pricing calculator ---------- */
  var calcCategory = document.querySelector(".calc-category");
  var calcPrice = document.querySelector(".calc-price");
  if (calcCategory && calcPrice) {
    var commissionOut = document.querySelector("[data-commission]");
    var proceedsOut = document.querySelector("[data-proceeds]");
    function calculate() {
      var rate = parseFloat(calcCategory.value) || 0;
      var price = parseFloat(calcPrice.value) || 0;
      var fee = price * rate / 100;
      var naira = function (n) { return "₦" + n.toLocaleString("en-NG", { maximumFractionDigits: 0 }); };
      if (commissionOut) commissionOut.textContent = naira(fee);
      if (proceedsOut) proceedsOut.textContent = naira(Math.max(0, price - fee));
    }
    calcCategory.addEventListener("change", calculate);
    calcPrice.addEventListener("input", calculate);
    calculate();
  }

  /* ---------- Auth tabs ---------- */
  var authTabs = document.querySelectorAll(".auth-tabs button");
  var authSubmit = document.querySelector(".auth-submit");
  Array.prototype.forEach.call(authTabs, function (tab) {
    tab.addEventListener("click", function () {
      Array.prototype.forEach.call(authTabs, function (t) { t.classList.remove("active"); });
      tab.classList.add("active");
      if (authSubmit) authSubmit.textContent = tab.textContent.trim();
    });
  });

  /* ---------- Carousel controls (home store row) ---------- */
  var viewport = document.querySelector(".store-viewport");
  var prev = document.querySelector("[data-carousel-prev]");
  var next = document.querySelector("[data-carousel-next]");
  if (viewport && prev && next) {
    var step = 320;
    prev.addEventListener("click", function () { viewport.scrollBy({ left: -step, behavior: "smooth" }); });
    next.addEventListener("click", function () { viewport.scrollBy({ left: step, behavior: "smooth" }); });
  }
})();
