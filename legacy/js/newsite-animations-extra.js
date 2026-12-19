/* ==========================================================================
   JOVAN — Extra animation library
   Activates via data-* attributes. Works with the Motion toggle.
   ========================================================================== */
(function () {
  "use strict";

  var root = document.documentElement;
  function motionOff() { return root.getAttribute("data-motion") === "off"; }
  function raf(fn) { return window.requestAnimationFrame(fn); }

  /* ----------------------------------------------------------------------
     Helpers: format numbers
     ---------------------------------------------------------------------- */
  function naira(n) {
    return "₦" + Math.round(n).toLocaleString("en-NG");
  }

  /* ----------------------------------------------------------------------
     1. Animated counters  [data-count="1200"] [data-count-prefix] [data-count-suffix]
     ---------------------------------------------------------------------- */
  var counters = Array.prototype.slice.call(document.querySelectorAll("[data-count]"));

  function runCounter(el) {
    var target = parseFloat(el.getAttribute("data-count")) || 0;
    var prefix = el.getAttribute("data-count-prefix") || "";
    var suffix = el.getAttribute("data-count-suffix") || "";
    var format = el.getAttribute("data-count-format") || "number";
    var duration = parseInt(el.getAttribute("data-count-duration") || "1500", 10);
    var decimals = parseInt(el.getAttribute("data-count-decimals") || "0", 10);

    function output(v) {
      var num = v.toFixed(decimals);
      if (format === "naira") return "₦" + Number(num).toLocaleString("en-NG", { maximumFractionDigits: decimals });
      if (format === "comma") return Number(num).toLocaleString("en-NG", { maximumFractionDigits: decimals });
      return prefix + num + suffix;
    }

    if (motionOff()) { el.textContent = output(target); return; }

    var started = null;
    function step(now) {
      if (started === null) started = now;
      var p = Math.min(1, (now - started) / duration);
      var eased = 1 - Math.pow(1 - p, 4);
      el.textContent = output(target * eased);
      if (p < 1) raf(step);
      else el.textContent = output(target);
    }
    el.textContent = output(0);
    raf(step);
  }

  /* ----------------------------------------------------------------------
     2. Split-text reveal  [data-split] [data-split-step="45"]
     ---------------------------------------------------------------------- */
  var splitEls = Array.prototype.slice.call(document.querySelectorAll("[data-split]"));

  splitEls.forEach(function (el) {
    var words = el.textContent.trim().split(/\s+/);
    var step = parseInt(el.getAttribute("data-split-step") || "45", 10);
    el.textContent = "";
    el.classList.add("split-text");
    words.forEach(function (word, i) {
      var span = document.createElement("span");
      span.className = "split-word";
      span.textContent = word;
      span.style.setProperty("--word-delay", (i * step) + "ms");
      el.appendChild(span);
      if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
    });
  });

  /* ----------------------------------------------------------------------
     3. Typewriter  [data-type="text"] [data-type-speed="45"]
     ---------------------------------------------------------------------- */
  var typeEls = Array.prototype.slice.call(document.querySelectorAll("[data-type]"));

  function runType(el) {
    var text = el.getAttribute("data-type") || "";
    var speed = parseInt(el.getAttribute("data-type-speed") || "45", 10);
    if (motionOff()) { el.textContent = text; return; }
    el.textContent = "";
    var i = 0;
    (function tick() {
      if (i <= text.length) {
        el.textContent = text.slice(0, i++);
        window.setTimeout(tick, speed);
      }
    })();
  }

  /* ----------------------------------------------------------------------
     4. Text scramble  [data-scramble="FINAL TEXT"]
     ---------------------------------------------------------------------- */
  var scrambleEls = Array.prototype.slice.call(document.querySelectorAll("[data-scramble]"));
  var glyphs = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&@";

  function runScramble(el) {
    var target = el.getAttribute("data-scramble") || el.textContent;
    if (motionOff()) { el.textContent = target; return; }
    var iteration = 0;
    var timer = window.setInterval(function () {
      el.textContent = target.split("").map(function (c, i) {
        if (c === " ") return " ";
        return i < iteration ? c : glyphs[Math.floor(Math.random() * glyphs.length)];
      }).join("");
      iteration += 1 / 3;
      if (iteration >= target.length) {
        window.clearInterval(timer);
        el.textContent = target;
      }
    }, 38);
  }

  /* ----------------------------------------------------------------------
     5. Shared in-view observer for counters / type / scramble / split / rings
     ---------------------------------------------------------------------- */
  var animatedEls = counters.concat(splitEls, typeEls, scrambleEls,
    Array.prototype.slice.call(document.querySelectorAll("[data-ring]")));

  var animObserver = ("IntersectionObserver" in window)
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          if (el.hasAttribute("data-count")) runCounter(el);
          if (el.hasAttribute("data-type")) runType(el);
          if (el.hasAttribute("data-scramble")) runScramble(el);
          if (el.hasAttribute("data-split")) el.classList.add("is-visible");
          if (el.hasAttribute("data-ring")) updateRing(el, true);
          animObserver.unobserve(el);
        });
      }, { threshold: 0.25, rootMargin: "0px 0px -40px 0px" })
    : null;

  function watchAll() {
    animatedEls.forEach(function (el) {
      if (animObserver) animObserver.observe(el);
      else {
        if (el.hasAttribute("data-count")) runCounter(el);
        if (el.hasAttribute("data-type")) runType(el);
        if (el.hasAttribute("data-scramble")) runScramble(el);
        if (el.hasAttribute("data-split")) el.classList.add("is-visible");
      }
    });
  }
  watchAll();

  /* ----------------------------------------------------------------------
     6. Marquee: duplicate track for a seamless infinite loop
     ---------------------------------------------------------------------- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-marquee]"), function (el) {
    var track = el.querySelector(".marquee-track");
    if (!track || track.dataset.doubled) return;
    track.innerHTML += track.innerHTML;
    track.dataset.doubled = "1";
    var speed = el.getAttribute("data-marquee-speed");
    if (speed) track.style.setProperty("--marquee-speed", speed + "s");
  });

  /* ----------------------------------------------------------------------
     7. Card tilt + glare  [data-tilt]
     ---------------------------------------------------------------------- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-tilt]"), function (el) {
    if (!el.querySelector(".tilt-glare")) {
      var glare = document.createElement("span");
      glare.className = "tilt-glare";
      glare.setAttribute("aria-hidden", "true");
      el.appendChild(glare);
    }
    el.addEventListener("pointermove", function (e) {
      if (motionOff()) return;
      var r = el.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      el.style.setProperty("--ry", ((px - .5) * 16).toFixed(2) + "deg");
      el.style.setProperty("--rx", ((.5 - py) * 16).toFixed(2) + "deg");
      el.style.setProperty("--gx", (px * 100).toFixed(1) + "%");
      el.style.setProperty("--gy", (py * 100).toFixed(1) + "%");
    });
    el.addEventListener("pointerleave", function () {
      el.style.setProperty("--ry", "0deg");
      el.style.setProperty("--rx", "0deg");
      el.style.setProperty("--tz", "0px");
    });
  });

  /* ----------------------------------------------------------------------
     8. Magnetic buttons  [data-magnetic]
     ---------------------------------------------------------------------- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-magnetic]"), function (el) {
    el.addEventListener("pointermove", function (e) {
      if (motionOff()) return;
      var r = el.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) * .22;
      var dy = (e.clientY - (r.top + r.height / 2)) * .28;
      el.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px)";
    });
    el.addEventListener("pointerleave", function () { el.style.transform = ""; });
  });

  /* ----------------------------------------------------------------------
     9. Click ripple  [data-ripple]
     ---------------------------------------------------------------------- */
  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-ripple]") : null;
    if (!el || motionOff()) return;
    var r = el.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 2;
    var span = document.createElement("span");
    span.className = "ripple";
    span.style.width = span.style.height = size + "px";
    span.style.left = ((e.clientX - r.left) - size / 2) + "px";
    span.style.top = ((e.clientY - r.top) - size / 2) + "px";
    el.appendChild(span);
    window.setTimeout(function () { span.remove(); }, 700);
  });

  /* ----------------------------------------------------------------------
     10. Scroll grow lines  [data-grow-line]
     ---------------------------------------------------------------------- */
  var growLines = Array.prototype.slice.call(document.querySelectorAll("[data-grow-line]"));
  var rings = Array.prototype.slice.call(document.querySelectorAll("[data-ring]"));

  function updateRing(el, instant) {
    var circle = el.querySelector(".ring-value");
    if (!circle) return;
    var r = parseFloat(circle.getAttribute("data-radius") || "34");
    var circumference = 2 * Math.PI * r;
    circle.style.strokeDasharray = circumference;
    var fixed = el.getAttribute("data-ring");
    var p;
    if (fixed !== null && instant) p = parseFloat(fixed) / 100;
    else {
      var rect = el.getBoundingClientRect();
      p = (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
      p = Math.max(0, Math.min(1, p));
    }
    circle.style.strokeDashoffset = circumference * (1 - Math.max(0, Math.min(1, p)));
    var label = el.querySelector(".ring-label");
    if (label) label.textContent = Math.round(p * 100) + "%";
  }

  var extraRaf = null;
  function updateScrollExtras() {
    if (extraRaf) return;
    extraRaf = raf(function () {
      growLines.forEach(function (el) {
        var rect = el.getBoundingClientRect();
        var p = (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
        p = Math.max(0, Math.min(1, p));
        var span = el.querySelector("span");
        if (span) span.style.width = (p * 100).toFixed(1) + "%";
      });
      rings.forEach(function (el) { updateRing(el, false); });
      extraRaf = null;
    });
  }
  window.addEventListener("scroll", updateScrollExtras, { passive: true });
  window.addEventListener("resize", updateScrollExtras);
  updateScrollExtras();

  /* ----------------------------------------------------------------------
     11. Flip cards  [data-flip]
     ---------------------------------------------------------------------- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-flip]"), function (el) {
    el.addEventListener("click", function () { el.classList.toggle("is-flipped"); });
  });

  /* ----------------------------------------------------------------------
     Replay all animations (used by the showcase + Motion toggle)
     ---------------------------------------------------------------------- */
  function replay() {
    counters.forEach(runCounter);
    typeEls.forEach(runType);
    scrambleEls.forEach(runScramble);
    splitEls.forEach(function (el) { el.classList.remove("is-visible"); });
    rings.forEach(function (el) { updateRing(el, false); });
    if (animObserver) {
      animatedEls.forEach(function (el) {
        animObserver.unobserve(el);
        animObserver.observe(el);
      });
    }
    if (window.JovanScroll) window.JovanScroll.replayReveals();
  }

  window.JovanAnimations = {
    replay: replay,
    refresh: function () {
      animatedEls = animatedEls.concat(Array.prototype.slice.call(document.querySelectorAll(
        "[data-count],[data-split],[data-type],[data-scramble],[data-ring]"
      ))).filter(function (el, i, arr) { return arr.indexOf(el) === i; });
      watchAll();
    },
    motionOff: motionOff
  };

  /* Showcase buttons */
  Array.prototype.forEach.call(document.querySelectorAll("[data-replay], [data-replay-all]"), function (btn) {
    btn.addEventListener("click", function () {
      var target = btn.getAttribute("data-replay");
      if (target) {
        var el = document.getElementById(target);
        if (!el) return;
        if (el.hasAttribute("data-count")) runCounter(el);
        if (el.hasAttribute("data-type")) runType(el);
        if (el.hasAttribute("data-scramble")) runScramble(el);
        if (el.hasAttribute("data-split")) {
          el.classList.remove("is-visible");
          window.setTimeout(function () { el.classList.add("is-visible"); }, 40);
        }
      } else {
        replay();
      }
    });
  });
})();
