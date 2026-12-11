(function () {
  "use strict";
  const J = window.Jovan;

  function orderFromUrl() {
    const id = new URLSearchParams(location.search).get("order");
    const user = J.currentUser();
    return {
      id: id,
      user: user,
      order: id && user ? J.getOrders().find(function (item) {
        return item.id === id && item.customerId === user.id;
      }) : null
    };
  }

  function copyValue(value, button) {
    const done = function () {
      const original = button.textContent;
      button.textContent = "Copied";
      window.setTimeout(function () { button.textContent = original; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(function () { fallbackCopy(value, done); });
    } else {
      fallbackCopy(value, done);
    }
  }

  function fallbackCopy(value, done) {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    try {
      document.execCommand("copy");
      done();
    } catch (_) {
      J.toast("Copy was unavailable. Select the value and copy it manually.", true);
    }
    field.remove();
  }

  function copyRow(label, value) {
    return '<div class="transfer-detail-row"><span><small>' + J.escapeHtml(label) + '</small><strong>' + J.escapeHtml(value) + '</strong></span><button type="button" class="copy-button" data-copy="' + J.escapeHtml(value) + '" aria-label="Copy ' + J.escapeHtml(label) + '">Copy</button></div>';
  }

  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(function () {
      const root = document.getElementById("transfer-root");
      const selected = orderFromUrl();
      if (!selected.user) {
        location.href = "auth.html?mode=login&next=cart.html";
        return;
      }
      if (!selected.order) {
        root.innerHTML = '<div class="checkout-flow-error"><span class="eyebrow">ORDER NOT FOUND</span><h1>We could not open this transfer.</h1><p>Return to your cart or dashboard and try checkout again.</p><a class="button button-primary" href="cart.html">Return to cart ↗</a></div>';
        return;
      }
      const order = selected.order;
      const accountNumber = String(order.vendorAccountNumber || "");
      const accountName = String(order.vendorAccountName || "");
      const bankName = String(order.vendorBankName || "");
      const amount = J.formatMoney(order.total, order.currency);
      root.innerHTML = '<div class="checkout-flow-card transfer-card"><span class="eyebrow">STEP 1 / MAKE YOUR TRANSFER</span><h1>Send payment to <em>' + J.escapeHtml(order.vendorName || "the vendor") + '</em></h1><p>Copy the details below into your bank app, then complete the transfer. Keep the reference for your records.</p><div class="transfer-amount"><small>AMOUNT TO TRANSFER</small><strong>' + J.escapeHtml(amount) + '</strong><span>Order ' + J.escapeHtml(order.id) + '</span></div><div class="transfer-details">' + copyRow("BANK", bankName) + copyRow("ACCOUNT NAME", accountName) + copyRow("ACCOUNT NUMBER", accountNumber) + '</div><button type="button" class="button button-outline" id="copy-all-transfer">Copy all transfer details</button><div class="transfer-next"><strong>After you send the payment</strong><p>Continue to the confirmation page and enter your transfer details for the vendor.</p><a class="button button-primary" href="verification.html?order=' + encodeURIComponent(order.id) + '">I have sent payment <span>↗</span></a></div></div>';
      root.querySelectorAll("[data-copy]").forEach(function (button) {
        button.addEventListener("click", function () { copyValue(button.dataset.copy, button); });
      });
      document.getElementById("copy-all-transfer").addEventListener("click", function (event) {
        copyValue("Bank: " + bankName + "\nAccount name: " + accountName + "\nAccount number: " + accountNumber + "\nAmount: " + amount, event.currentTarget);
      });
    });
  });
}());
