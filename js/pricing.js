(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    const buttons = Array.from(document.querySelectorAll("[data-billing]"));
    const price = document.getElementById("subscription-price");
    const period = document.getElementById("subscription-period");
    const effective = document.getElementById("subscription-effective");
    const billingNote = document.getElementById("billing-note");
    const salesInput = document.getElementById("monthly-sales");
    const commissionOutput = document.getElementById("commission-estimate");
    const subscriptionOutput = document.getElementById("subscription-estimate");
    const recommendation = document.getElementById("plan-recommendation");
    let annual = false;

    function formatNaira(amount) {
      return new Intl.NumberFormat("en-NG", {
        style: "currency",
        currency: "NGN",
        maximumFractionDigits: 0
      }).format(amount);
    }

    function updateCalculator() {
      if (!salesInput || !commissionOutput || !subscriptionOutput || !recommendation) return;
      const rawValue = salesInput.value.trim();
      const amount = Number(rawValue);
      const invalid = rawValue !== "" && (!Number.isFinite(amount) || amount < 0 || amount > 1000000000);
      salesInput.setAttribute("aria-invalid", String(invalid));
      if (invalid) {
        commissionOutput.textContent = "—";
        recommendation.textContent = "Enter a monthly sales estimate from ₦0 to ₦1,000,000,000.";
        return;
      }

      const monthlyFixed = annual ? 200000 / 12 : 40000 / 2;
      subscriptionOutput.textContent = formatNaira(monthlyFixed);
      if (rawValue === "") {
        commissionOutput.textContent = formatNaira(0);
        recommendation.textContent = "Enter your monthly sales to compare the estimated JOVAN fees.";
        return;
      }

      const salesShare = amount * 0.1;
      commissionOutput.textContent = formatNaira(salesShare);
      if (salesShare < monthlyFixed) {
        recommendation.textContent = "At this sales estimate, the 10% sales-share plan has the lower monthly JOVAN fee by " +
          formatNaira(monthlyFixed - salesShare) + ".";
      } else if (salesShare > monthlyFixed) {
        recommendation.textContent = "At this sales estimate, the fixed subscription has the lower monthly-equivalent JOVAN fee by " +
          formatNaira(salesShare - monthlyFixed) + ".";
      } else {
        recommendation.textContent = "At this sales estimate, both plans have the same monthly-equivalent JOVAN fee.";
      }
    }

    function selectBilling(button) {
      annual = button.dataset.billing === "annual";
      buttons.forEach(function (item) {
        const selected = item === button;
        item.setAttribute("aria-pressed", String(selected));
      });
      if (price && period && effective) {
        price.textContent = annual ? price.dataset.annual : price.dataset.monthly;
        period.textContent = annual ? "per year" : "per 2 months";
        effective.textContent = annual ? "Equivalent to ₦16,667 per month" : "Equivalent to ₦20,000 per month";
      }
      if (billingNote) {
        billingNote.textContent = annual
          ? "₦200,000 for 12 months. Pay for 10 months and get 2 months free; the sales-share plan is unchanged."
          : "₦40,000 every 2 months. The sales-share plan is unchanged.";
      }
      updateCalculator();
    }

    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        selectBilling(button);
      });
    });
    if (salesInput) salesInput.addEventListener("input", updateCalculator);
    updateCalculator();
  });
}());
