(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const root = document.getElementById("verification-root");
    if (!root) return;
    root.innerHTML = '<div class="checkout-flow-error"><span class="eyebrow">CHECKOUT UPDATED</span><h1>Manual payment confirmation is no longer available.</h1><p>JOVAN confirms orders through verified Paystack payments only. Do not send bank details, transfer references, or screenshots here. If you have an older pending transfer order, contact <a href="mailto:support@jovan.app?subject=Legacy%20transfer%20order">JOVAN Support</a>.</p><a class="button button-primary" href="marketplace.html">Return to marketplace ↗</a></div>';
  });
}());
