(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    const buttons = Array.from(document.querySelectorAll("[data-billing]"));
    const prices = Array.from(document.querySelectorAll("[data-monthly][data-annual]"));
    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        const annual = button.dataset.billing === "annual";
        buttons.forEach(function (item) { item.classList.toggle("active", item === button); });
        prices.forEach(function (price) {
          price.innerHTML = (annual ? price.dataset.annual : price.dataset.monthly) + '<small>/ ' + (annual ? "year" : "month") + '</small>';
        });
      });
    });
  });
}());
