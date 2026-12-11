(function () {
  "use strict";
  const J = window.Jovan, K = J.KEYS;

  function orderForCurrentUser() {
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

  function verificationMarkup(order, user) {
    return '<div class="checkout-flow-card verification-card"><span class="eyebrow">STEP 2 / PAYMENT CONFIRMATION</span><h1>Send your transfer details</h1><p>Enter the details exactly as they appear in your bank app. JOVAN will open your email app so you can send them to <strong>' + J.escapeHtml(order.vendorName || "the vendor") + '</strong>.</p><form id="verification-form" class="dashboard-form"><div class="form-grid"><label>ACCOUNT NUMBER<input name="accountNumber" inputmode="numeric" autocomplete="off" required maxlength="30" placeholder="Your transfer account number"></label><label>ACCOUNT NAME<input name="accountName" autocomplete="name" required maxlength="70" placeholder="Name on the transfer account"></label><label>BANK ACCOUNT<input name="bankAccount" autocomplete="off" required maxlength="70" placeholder="Bank used for the transfer"></label><label>EMAIL<input name="email" type="email" autocomplete="email" required value="' + J.escapeHtml(user.email || "") + '" placeholder="you@example.com"></label><label>PHONE NUMBER<input name="phone" type="tel" autocomplete="tel" required value="' + J.escapeHtml(user.phone || "") + '" placeholder="+234 800 000 0000"></label><label>TIME OF TRANSFER<input name="transferTime" type="datetime-local" required></label><label>TRANSFER REFERENCE<input name="transferReference" required maxlength="100" placeholder="Bank transfer reference"></label></div><button type="submit" class="button button-primary">Send confirmation details <span>↗</span></button><p id="verification-status" class="checkout-flow-status" role="status"></p></form></div>';
  }

  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(function () {
      const root = document.getElementById("verification-root");
      const selected = orderForCurrentUser();
      if (!selected.user) {
        location.href = "auth.html?mode=login&next=cart.html";
        return;
      }
      if (!selected.order) {
        root.innerHTML = '<div class="checkout-flow-error"><span class="eyebrow">ORDER NOT FOUND</span><h1>We could not open this confirmation.</h1><p>Return to your cart or dashboard and try checkout again.</p><a class="button button-primary" href="cart.html">Return to cart ↗</a></div>';
        return;
      }
      const order = selected.order;
      root.innerHTML = verificationMarkup(order, selected.user);
      const form = document.getElementById("verification-form");
      form.elements.transferTime.value = new Date().toISOString().slice(0, 16);
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const status = document.getElementById("verification-status");
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        status.textContent = "Preparing your confirmation...";
        try {
          const data = new FormData(form);
          const vendorEmail = String(order.vendorEmail || "").trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vendorEmail)) {
            throw new Error("This vendor has not added a valid email for payment confirmation.");
          }
          const details = {
            accountNumber: String(data.get("accountNumber")).trim(),
            accountName: String(data.get("accountName")).trim(),
            bankAccount: String(data.get("bankAccount")).trim(),
            email: String(data.get("email")).trim(),
            phone: String(data.get("phone")).trim(),
            transferTime: String(data.get("transferTime")).trim(),
            transferReference: String(data.get("transferReference")).trim()
          };
          const orders = J.getOrders();
          const saved = orders.find(function (item) { return item.id === order.id; });
          if (!saved) throw new Error("Your order could not be found.");
          saved.paymentStatus = "Verification submitted";
          saved.verificationSubmittedAt = new Date().toISOString();
          saved.verificationReference = details.transferReference;
          saved.verificationDetails = details;
          if (!J.write(K.orders, orders)) throw new Error("Could not save your payment confirmation.");
          await J.flush();
          J.addNotification(order.vendorId, "Payment confirmation submitted", selected.user.name + " submitted transfer details for " + (order.vendorName || "your store") + ".", "payment", { id: order.id });
          J.addNotification(selected.user.id, "Payment confirmation submitted", "Your transfer details were prepared for " + (order.vendorName || "the vendor") + ". The vendor must confirm payment.", "payment", { id: order.id });
          const subject = "JOVAN payment confirmation - " + details.transferReference;
          const body = [
            "JOVAN PAYMENT CONFIRMATION",
            "",
            "Store: " + (order.vendorName || "JOVAN vendor"),
            "Order: " + order.id,
            "Amount: " + J.formatMoney(order.total, order.currency),
            "Delivery: " + order.delivery,
            "",
            "ACCOUNT NUMBER: " + details.accountNumber,
            "ACCOUNT NAME: " + details.accountName,
            "BANK ACCOUNT: " + details.bankAccount,
            "EMAIL: " + details.email,
            "PHONE NUMBER: " + details.phone,
            "TIME OF TRANSFER: " + details.transferTime,
            "TRANSFER REFERENCE: " + details.transferReference,
            "",
            "JOVAN does not verify bank transfers. Please confirm this payment with your bank before fulfilling the order."
          ].join("\n");
          window.open("mailto:" + vendorEmail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body), "_blank");
          location.href = "confirmation.html?order=" + encodeURIComponent(order.id);
        } catch (error) {
          console.error("Could not submit payment confirmation:", error.message);
          status.textContent = error.message || "Your confirmation could not be submitted.";
          submit.disabled = false;
        }
      });
    });
  });
}());
