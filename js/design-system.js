(function () {
  "use strict";

  var themeToggle = document.getElementById("theme-toggle");
  var themeLabel = document.getElementById("theme-label");
  var root = document.documentElement;
  var dialog = document.getElementById("demo-modal");
  var toastRegion = document.getElementById("toast-region");

  function showToast(message, isError) {
    var toast = document.createElement("div");
    toast.className = "jds-toast" + (isError ? " jds-toast-error" : "");
    toast.setAttribute("role", isError ? "alert" : "status");
    toast.textContent = message;
    toastRegion.appendChild(toast);
    window.setTimeout(function () {
      toast.remove();
    }, 3500);
  }

  themeToggle.addEventListener("click", function () {
    var dark = root.getAttribute("data-theme") !== "dark";
    root.setAttribute("data-theme", dark ? "dark" : "light");
    themeToggle.setAttribute("aria-pressed", String(dark));
    themeLabel.textContent = dark ? "Light mode" : "Dark mode";
  });

  document.querySelectorAll("[data-toast]").forEach(function (button) {
    button.addEventListener("click", function () {
      showToast(button.getAttribute("data-toast"), false);
    });
  });

  document.getElementById("show-toast").addEventListener("click", function () {
    showToast("Your changes are saved. This is a sample confirmation.", false);
  });
  document.getElementById("show-error-toast").addEventListener("click", function () {
    showToast("We could not complete that action. Try again.", true);
  });

  document.getElementById("loading-demo").addEventListener("click", function (event) {
    var button = event.currentTarget;
    var originalLabel = button.textContent;
    button.disabled = true;
    button.innerHTML = '<span class="jds-spinner" aria-hidden="true"></span><span>Loading preview…</span>';
    button.setAttribute("aria-busy", "true");
    window.setTimeout(function () {
      button.textContent = originalLabel;
      button.disabled = false;
      button.removeAttribute("aria-busy");
      showToast("Preview loading state complete. No data was changed.", false);
    }, 1100);
  });

  document.getElementById("field-demo").addEventListener("submit", function (event) {
    event.preventDefault();
    var input = document.getElementById("store-name");
    var error = document.getElementById("store-name-error");
    var invalid = !input.value.trim();
    input.setAttribute("aria-invalid", String(invalid));
    error.hidden = !invalid;
    if (invalid) {
      input.setAttribute("aria-describedby", "store-name-hint store-name-error");
      input.focus();
    } else {
      input.setAttribute("aria-describedby", "store-name-hint");
      showToast("Validation passed for this local component preview.", false);
    }
  });

  var tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  function selectTab(tab) {
    tabs.forEach(function (candidate) {
      var selected = candidate === tab;
      candidate.setAttribute("aria-selected", String(selected));
      candidate.setAttribute("tabindex", selected ? "0" : "-1");
      document.getElementById(candidate.getAttribute("aria-controls")).hidden = !selected;
    });
    tab.focus();
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () {
      selectTab(tab);
    });
    tab.addEventListener("keydown", function (event) {
      var nextIndex = index;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") nextIndex = (index + tabs.length - 1) % tabs.length;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[nextIndex]);
    });
  });

  document.getElementById("open-modal").addEventListener("click", function () {
    dialog.showModal();
  });
  document.getElementById("close-modal").addEventListener("click", function () {
    dialog.close();
  });
  document.getElementById("cancel-modal").addEventListener("click", function () {
    dialog.close();
  });
  document.getElementById("confirm-modal").addEventListener("click", function () {
    dialog.close();
    showToast("Confirmation preview closed.", false);
  });
  dialog.addEventListener("click", function (event) {
    if (event.target === dialog) dialog.close();
  });

  var sections = Array.from(document.querySelectorAll(".jds-section[id], .jds-hero[id]"));
  var sectionLinks = Array.from(document.querySelectorAll(".jds-side-nav a"));
  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("jds-reveal");
        sectionLinks.forEach(function (link) {
          if (link.getAttribute("href") === "#" + entry.target.id) {
            link.setAttribute("aria-current", "location");
          } else {
            link.removeAttribute("aria-current");
          }
        });
      });
    }, { rootMargin: "-25% 0px -65% 0px" });
    sections.forEach(function (section) {
      observer.observe(section);
    });
  } else {
    sections.forEach(function (section) {
      section.classList.add("jds-reveal");
    });
  }
})();
