(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    const rates = window.JovanCommissionRates;
    const categorySelect = document.getElementById("fee-category");
    const priceInput = document.getElementById("item-price");
    const commissionOutput = document.getElementById("commission-estimate");
    const proceedsOutput = document.getElementById("vendor-proceeds-estimate");
    const note = document.getElementById("fee-calculation-note");
    const tableBody = document.getElementById("commission-rates-body");

    function formatNaira(amount) {
      return new Intl.NumberFormat("en-NG", {
        style: "currency",
        currency: "NGN",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
      }).format(amount);
    }

    if (!rates || !categorySelect || !priceInput || !commissionOutput || !proceedsOutput || !note || !tableBody) {
      return;
    }

    tableBody.textContent = "";
    rates.categories.forEach(function (category) {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.name + " · " + (category.basisPoints / 100) + "%";
      option.selected = category.id === "others";
      categorySelect.appendChild(option);

      const row = document.createElement("tr");
      const nameCell = document.createElement("th");
      nameCell.scope = "row";
      nameCell.textContent = category.name;
      const rateCell = document.createElement("td");
      rateCell.textContent = (category.basisPoints / 100) + "%";
      row.appendChild(nameCell);
      row.appendChild(rateCell);
      tableBody.appendChild(row);
    });

    function updateEstimate() {
      const rawValue = priceInput.value.trim();
      const amount = Number(rawValue);
      const category = rates.resolve(categorySelect.value);
      const invalid = rawValue !== "" && (!Number.isFinite(amount) || amount < 0 || amount > 1000000000);
      priceInput.setAttribute("aria-invalid", String(invalid));
      if (invalid || !category) {
        commissionOutput.textContent = "—";
        proceedsOutput.textContent = "—";
        note.textContent = invalid
          ? "Enter an item price from ₦0 to ₦1,000,000,000."
          : "The selected commission category is unavailable.";
        return;
      }

      const amountKobo = rawValue === "" ? 0 : Math.round(amount * 100);
      const commissionKobo = rates.calculateCommissionKobo(amountKobo, category.id);
      if (commissionKobo === null) {
        commissionOutput.textContent = "—";
        proceedsOutput.textContent = "—";
        note.textContent = "The fee estimate is outside the supported amount range.";
        return;
      }
      const commission = commissionKobo / 100;
      const proceeds = (amountKobo - commissionKobo) / 100;
      commissionOutput.textContent = formatNaira(commission);
      proceedsOutput.textContent = formatNaira(proceeds);
      note.textContent = rawValue === ""
        ? category.name + " uses a " + (category.basisPoints / 100) + "% rate. Enter an item price to estimate the fee."
        : "Estimated " + (category.basisPoints / 100) + "% commission on " + formatNaira(amount) + ".";
    }

    categorySelect.addEventListener("change", updateEstimate);
    priceInput.addEventListener("input", updateEstimate);
    updateEstimate();
  });
}());
