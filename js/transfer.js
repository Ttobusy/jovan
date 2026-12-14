(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const root = document.getElementById("transfer-root");
    if (!root) return;
    root.innerHTML = '<div class="checkout-flow-error"><span class="eyebrow">CHECKOUT UPDATED</span><h1>Direct bank transfers are no longer available for JOVAN orders.</h1><p>Place new orders through verified Paystack checkout so payment and vendor commission are recorded correctly. If you have an older pending transfer order, contact <a href="mailto:support@jovan.app?subject=Legacy%20transfer%20order">JOVAN Support</a> before taking further action.</p><a class="button button-primary" href="cart.html">Return to cart ↗</a></div>';
  });
}());
