(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const search = document.getElementById("support-search");
    const status = document.getElementById("support-result-status");
    const noResults = document.getElementById("support-no-results");
    const categories = Array.from(document.querySelectorAll("[data-faq-category]"));
    const items = Array.from(document.querySelectorAll("[data-faq-item]"));
    const filters = Array.from(document.querySelectorAll("[data-faq-filter]"));
    let activeCategory = "all";

    items.forEach(function (item, index) {
      if (!item.id) item.id = "support-answer-" + (index + 1);
    });

    function updateResults() {
      const query = search.value.trim().toLowerCase();
      let visibleCount = 0;
      categories.forEach(function (category) {
        let visibleInCategory = 0;
        const categoryMatches = activeCategory === "all" || category.dataset.faqCategory === activeCategory;
        category.querySelectorAll("[data-faq-item]").forEach(function (item) {
          const matchesQuery = !query || item.textContent.toLowerCase().indexOf(query) >= 0;
          item.hidden = !categoryMatches || !matchesQuery;
          if (!item.hidden) {
            visibleInCategory += 1;
            visibleCount += 1;
          }
        });
        category.hidden = visibleInCategory === 0;
      });

      noResults.hidden = visibleCount > 0;
      status.textContent = visibleCount + (visibleCount === 1 ? " answer shown." : " answers shown.");
    }

    filters.forEach(function (filter) {
      filter.addEventListener("click", function () {
        activeCategory = filter.dataset.faqFilter;
        filters.forEach(function (item) {
          const selected = item === filter;
          item.classList.toggle("active", selected);
          item.setAttribute("aria-pressed", String(selected));
        });
        updateResults();
      });
    });

    search.addEventListener("input", updateResults);

    const askButton = document.getElementById("support-ask-jovan");
    const assistantButton = document.querySelector(".ai-fab");
    if (askButton && assistantButton) {
      askButton.addEventListener("click", function () {
        assistantButton.click();
        window.setTimeout(function () {
          const input = document.querySelector(".ai-widget-form input");
          if (input) input.focus();
        }, 0);
      });
    }

    updateResults();
  });
}());
