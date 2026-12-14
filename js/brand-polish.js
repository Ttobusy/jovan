(function () {
  "use strict";

  var root = document.documentElement;
  var header = document.querySelector(".site-header");
  var storageKey = "jovan.theme";
  var savedTheme = window.localStorage.getItem(storageKey);
  var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  var isDark = savedTheme ? savedTheme === "dark" : prefersDark;

  function icon(name) {
    var paths = {
      menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
      moon: '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
      sparkles: '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z"/>',
      bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + "</svg>";
  }

  function updateThemeButton(button) {
    var dark = root.getAttribute("data-theme") === "dark";
    button.innerHTML = icon(dark ? "sun" : "moon");
    button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    button.setAttribute("aria-pressed", String(dark));
    button.title = dark ? "Switch to light mode" : "Switch to dark mode";
  }

  root.setAttribute("data-theme", isDark ? "dark" : "light");

  if (header) {
    var actions = header.querySelector(".header-actions");
    if (!actions) {
      actions = document.createElement("div");
      actions.className = "header-actions";
      header.appendChild(actions);
    }

    if (!actions.querySelector(".theme-toggle")) {
      var button = document.createElement("button");
      button.className = "theme-toggle";
      button.type = "button";
      updateThemeButton(button);
      button.addEventListener("click", function () {
        var dark = root.getAttribute("data-theme") !== "dark";
        root.setAttribute("data-theme", dark ? "dark" : "light");
        window.localStorage.setItem(storageKey, dark ? "dark" : "light");
        updateThemeButton(button);
      });
      actions.appendChild(button);
    }

    var menu = header.querySelector(".menu-toggle");
    if (menu) menu.innerHTML = icon("menu");

    var notification = header.querySelector(".notification-trigger");
    if (notification) {
      var notificationCount = notification.querySelector(".notification-count");
      notification.innerHTML = icon("bell");
      if (notificationCount) notification.appendChild(notificationCount);
    }
  }

  document.querySelectorAll(".ai-fab").forEach(function (button) {
    var label = button.querySelector("span");
    button.innerHTML = icon("sparkles") + "<span>" + (label ? label.textContent : "Ask JOVAN") + "</span>";
  });

  if (header) {
    var updateHeader = function () {
      header.classList.toggle("is-compact", window.scrollY > 24);
    };
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
  }
})();
