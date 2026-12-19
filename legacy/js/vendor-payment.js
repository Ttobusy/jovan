(function () {
  "use strict";
  const J = window.Jovan;

  function setStatus(message, failed) {
    const status = document.getElementById("vendor-payment-status");
    status.textContent = message;
    status.classList.toggle("is-error", Boolean(failed));
  }

  async function request(session, method, body) {
    const orderId = new URLSearchParams(location.search).get("order_id") || "";
    const response = await fetch("/api/payments/vendor-external-orders" + (method === "GET" ? "?order_id=" + encodeURIComponent(orderId) : ""), {
      method: method,
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + session.access_token,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(Object.assign({ order_id: orderId }, body)) } : {})
    });
    return window.JovanApi.readResponse(response, "Vendor payment");
  }

  function paymentInstructions(order, session) {
    const root = document.getElementById("vendor-payment-instructions");
    const details = order.payment_details || {};
    const formAllowed = order.vendor_payment_status === "awaiting_payment";
    let markup = "";
    if (order.vendor_payment_status === "vendor_confirmed") {
      const storeUrl = "/stores/" + encodeURIComponent(String(order.store_id || ""));
      markup = '<h2>Thank you for shopping at ' + J.escapeHtml(order.store_name || "this store") + ' using JOVAN.</h2>' +
        '<p>Please share this store with your audience, friends, and family to help it grow and get the recognition it deserves.</p>' +
        '<p><a class="button button-outline" href="' + J.escapeHtml(storeUrl) + '">Visit the store</a> ' +
        '<button class="button button-primary" type="button" id="vendor-payment-share">Share this store</button></p>';
    } else if (order.vendor_payment_status === "vendor_rejected") {
      markup = '<p class="is-error"><strong>The vendor could not confirm the reported payment.</strong> ' +
        J.escapeHtml(order.vendor_payment_rejection_reason || "Contact the store before sending payment again. A new order is needed to retry checkout.") + '</p>';
    } else if (order.payment_method === "vendor_paystack_link") {
      let safeUrl = "";
      try {
        const url = new URL(details.paystack_url);
        if (url.protocol === "https:" && /(^|\.)paystack\.com$/i.test(url.hostname)) safeUrl = url.href;
      } catch (_) {}
      if (!safeUrl) throw new Error("The vendor payment link is no longer valid. Contact the store before paying.");
      markup += '<p><a class="button button-primary" href="' + J.escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer">Open vendor Paystack checkout ↗</a></p>' +
        '<p>Complete payment on the vendor’s own Paystack page, then return here and enter the reference shown by Paystack.</p>';
    } else if (order.payment_method === "bank_transfer") {
      markup += '<div class="payment-return-receipt"><div><dt>Bank</dt><dd>' + J.escapeHtml(details.bank_name || "") + '</dd></div>' +
        '<div><dt>Account name</dt><dd>' + J.escapeHtml(details.account_name || "") + '</dd></div>' +
        '<div><dt>Account number</dt><dd><span id="vendor-bank-account">' + J.escapeHtml(details.account_number || "") + '</span> ' +
        '<button type="button" class="button button-outline" id="vendor-copy-account">Copy</button></dd></div></div>' +
        '<p>Use your own bank app to transfer the exact order total, then return here and enter your transfer reference.</p>';
    } else {
      throw new Error("This order does not have a supported vendor payment method.");
    }

    if (order.vendor_payment_status === "payment_reported") {
      markup += '<p class="status-chip">Payment reference submitted. Waiting for the vendor to review it.</p>';
    } else if (order.vendor_payment_status !== "vendor_confirmed" && order.vendor_payment_status !== "vendor_rejected") {
      if (formAllowed) {
        markup += '<form id="vendor-payment-reference-form"><label>Payment reference<input name="payment_reference" required minlength="3" maxlength="120" autocomplete="off" placeholder="Reference from your Paystack receipt or bank transfer"></label>' +
          '<button class="button button-primary" type="submit">Submit payment reference</button></form>';
      }
    }
    root.innerHTML = markup;
    root.hidden = false;
    const shareButton = root.querySelector("#vendor-payment-share");
    if (shareButton) {
      shareButton.addEventListener("click", async function () {
        const storeName = String(order.store_name || "this store");
        const storeUrl = new URL("/stores/" + encodeURIComponent(String(order.store_id || "")), location.origin).href;
        try {
          if (navigator.share) {
            await navigator.share({ title: storeName + " on JOVAN", text: "Thank you for shopping at " + storeName + " using JOVAN. Please share this store with your audience, friends, and family.", url: storeUrl });
          } else if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(storeUrl);
            J.toast("Store link copied. Share it with your audience, friends, and family.");
          } else {
            window.prompt("Copy this store link to share:", storeUrl);
          }
        } catch (error) {
          if (error.name !== "AbortError") {
            console.error("Could not share the vendor store:", error.message);
            J.toast("The store could not be shared. Use Visit the store and copy its link.", true);
          }
        }
      });
    }
    const copyButton = root.querySelector("#vendor-copy-account");
    if (copyButton) {
      copyButton.addEventListener("click", async function () {
        const accountNumber = String(details.account_number || "");
        try {
          await navigator.clipboard.writeText(accountNumber);
          copyButton.textContent = "Copied";
        } catch (error) {
          console.error("Could not copy vendor account number:", error.message);
          copyButton.textContent = "Select and copy";
        }
      });
    }
    const form = root.querySelector("#vendor-payment-reference-form");
    if (form) {
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        try {
          await request(session, "POST", {
            action: "report_payment",
            payment_reference: String(new FormData(form).get("payment_reference") || "").trim()
          });
          setStatus("Payment reference submitted. The vendor will review it; JOVAN does not verify external payments.", false);
          await loadOrder(session);
        } catch (error) {
          setStatus(error.message || "The payment reference could not be submitted.", true);
          submit.disabled = false;
        }
      });
    }
  }

  async function loadOrder(session) {
    const result = await request(session, "GET");
    const order = result.order;
    const amount = J.formatMoney(Number(order.amount_kobo) / 100, order.currency || "NGN");
    const receipt = document.getElementById("vendor-payment-receipt");
    receipt.innerHTML =
      '<div><dt>Order</dt><dd>' + J.escapeHtml(order.reference) + '</dd></div>' +
      '<div><dt>Total</dt><dd>' + J.escapeHtml(amount) + '</dd></div>' +
      '<div><dt>Payment status</dt><dd>' + J.escapeHtml(String(order.vendor_payment_status || "awaiting_payment").replace(/_/g, " ")) + '</dd></div>' +
      '<div><dt>Items</dt><dd>' + J.escapeHtml((order.items || []).map(function (item) { return item.name + " × " + item.quantity; }).join(", ")) + '</dd></div>';
    paymentInstructions(order, session);
    if (order.vendor_payment_status === "vendor_confirmed") {
      document.getElementById("vendor-payment-title").textContent = "Thank you for shopping at " + (order.store_name || "this store") + " using JOVAN.";
      document.title = "Thank you for shopping · JOVAN";
      setStatus("The vendor marked this payment as received. JOVAN did not independently verify it.", false);
    } else if (order.vendor_payment_status === "payment_reported") {
      setStatus("Your payment reference was submitted. Wait for the vendor to review it.", false);
    } else if (order.vendor_payment_status === "vendor_rejected") {
      setStatus("The vendor could not confirm the reported payment. Contact the store before taking any further action.", true);
    } else {
      setStatus("Follow the vendor’s payment instructions, then submit the payment reference here.", false);
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(async function () {
      const orderId = new URLSearchParams(location.search).get("order_id") || "";
      if (!orderId) throw new Error("This payment page is missing its order link.");
      const client = await J.getSupabaseClient();
      const auth = client && await client.auth.getSession();
      if (auth && auth.error) throw auth.error;
      const session = auth && auth.data.session;
      if (!session) {
        location.assign("auth.html?mode=login&next=" + encodeURIComponent("vendor-payment.html?order_id=" + orderId));
        return;
      }
      const refreshButton = document.getElementById("vendor-payment-refresh");
      if (refreshButton) {
        refreshButton.addEventListener("click", async function () {
          refreshButton.disabled = true;
          setStatus("Refreshing the vendor's order status…", false);
          try {
            await loadOrder(session);
          } catch (error) {
            setStatus(error.message || "The order status could not be refreshed.", true);
          } finally {
            refreshButton.disabled = false;
          }
        });
      }
      await loadOrder(session);
    }).catch(function (error) {
      console.error("Could not load vendor payment instructions:", error.message);
      setStatus(error.message || "Payment instructions could not be loaded. Open your customer dashboard and try again.", true);
    });
  });
}());
