(function () {
  "use strict";
  const J = window.Jovan;

  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(function () {
      const root = document.getElementById("confirmation-root");
      const id = new URLSearchParams(location.search).get("order");
      const user = J.currentUser();
      const order = id && user ? J.getOrders().find(function (item) {
        return item.id === id && item.customerId === user.id;
      }) : null;
      if (!user) {
        location.href = "auth.html?mode=login&next=cart.html";
        return;
      }
      if (!order) {
        root.innerHTML = '<div class="checkout-flow-error"><span class="eyebrow">ORDER NOT FOUND</span><h1>We could not find this confirmation.</h1><p>If you were charged, keep your payment reference and check the Support page for guidance while customer dashboard tools are being rebuilt.</p><a class="button button-primary" href="support.html">Payment help ↗</a></div>';
        return;
      }
      root.innerHTML = '<article class="checkout-flow-card confirmation-card"><span class="confirmation-sigil" aria-hidden="true">✓</span><span class="eyebrow">PAYMENT DETAILS SUBMITTED</span><h1>Thank you for choosing us,<br><em>' + J.escapeHtml(order.vendorName || "our vendor") + '</em></h1><p>Your payment confirmation has been submitted. Your order will be shipped and is on its way after the vendor confirms payment.</p><div class="confirmation-order"><small>ORDER REFERENCE</small><strong>' + J.escapeHtml(order.id) + '</strong><span>' + J.escapeHtml(J.formatMoney(order.total, order.currency)) + ' · ' + J.escapeHtml(order.vendorName || "JOVAN vendor") + '</span></div><div class="confirmation-actions"><a class="button button-primary" href="index.html">Return to homepage <span>↗</span></a><a class="button button-outline" href="marketplace.html">Continue shopping <span>→</span></a></div></article>';
    });
  });
}());
