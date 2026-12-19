(function () {
  "use strict";

  const J = window.Jovan;

  function setStatus(message, failed) {
    const status = document.getElementById("payment-return-status");
    status.textContent = message;
    status.classList.toggle("is-error", Boolean(failed));
  }

  async function verify(session, reference) {
    const response = await fetch("/api/payments/verify?reference=" + encodeURIComponent(reference), {
      headers: { "Accept": "application/json", "Authorization": "Bearer " + session.access_token }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Payment status could not be verified.");
    return result;
  }

  function showStoreThankYou(result) {
    const storeName = String(result.store_name || "").trim();
    const displayName = storeName || "the JOVAN store";
    const storeUrl = "/stores/" + encodeURIComponent(String(result.store_id || ""));
    const title = document.getElementById("payment-return-title");
    const shareCopy = document.getElementById("payment-return-share-copy");
    const shareButton = document.getElementById("payment-share-store");
    const storeLink = document.getElementById("payment-store-link");
    const motto = document.getElementById("payment-return-motto");
    title.textContent = "Thank you for shopping at " + displayName + " using JOVAN.";
    shareCopy.textContent = "Please share this store with your audience, friends, and family to help boost sales and give the maker the recognition they deserve. Thank you.";
    shareCopy.classList.remove("hidden");
    motto.classList.remove("hidden");
    shareButton.classList.remove("hidden");
    storeLink.href = storeUrl;
    storeLink.classList.remove("hidden");
    document.title = "Thank you for shopping · JOVAN";
    shareButton.addEventListener("click", async function () {
      const shareData = {
        title: displayName + " on JOVAN",
        text: "Thank you for shopping at " + displayName + " using JOVAN. Please share this store with your audience, friends, and family.",
        url: new URL(storeUrl, location.origin).href,
      };
      try {
        if (navigator.share) {
          await navigator.share(shareData);
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(shareData.url);
          J.toast("Store link copied. Share it with your audience, friends, and family.");
        } else {
          window.prompt("Copy this store link to share:", shareData.url);
        }
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Could not share the JOVAN store:", error.message);
          J.toast("The store could not be shared. Use Visit the store and copy its link.", true);
        }
      }
    }, { once: true });
  }

  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(async function () {
      const reference = new URLSearchParams(location.search).get("reference") || "";
      if (!/^jv_[a-f0-9]{36}$/.test(reference)) {
        setStatus("The payment reference is missing or invalid. Keep any bank confirmation and see the Support page for guidance.", true);
        return;
      }
      const client = await J.getSupabaseClient();
      const sessionResult = client && await client.auth.getSession();
      const session = sessionResult && sessionResult.data.session;
      if (!session) {
        setStatus("Your payment was submitted. Sign in with the account used at checkout to confirm its status.", true);
        return;
      }
      try {
        let result;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          result = await verify(session, reference);
          if (result.payment_status !== "pending") break;
          if (attempt < 4) await new Promise(function (resolve) { setTimeout(resolve, 1500); });
        }
        const receipt = document.getElementById("payment-return-receipt");
        receipt.innerHTML =
          '<div><dt>Payment reference</dt><dd>' + J.escapeHtml(reference) + '</dd></div>' +
          (Number.isFinite(Number(result.amount_kobo))
            ? '<div><dt>Order total</dt><dd>' + J.escapeHtml(J.formatMoney(Number(result.amount_kobo) / 100, "NGN")) + '</dd></div>'
            : "");
        if (result.payment_status === "paid") {
          if (window.JovanAnalytics) {
            window.JovanAnalytics.track("order_paid", { store_id: result.store_id, order_id: result.order_id });
          }
          const user = J.currentUser();
          if (user && !J.setCart([], user)) {
            setStatus("Payment confirmed. Your cart could not be cleared on this device; your order is safely saved.", true);
            return;
          }
          const printButton = document.getElementById("payment-print");
          printButton.classList.remove("hidden");
          printButton.addEventListener("click", function () { window.print(); });
          showStoreThankYou(result);
          if (result.vendor_notification_status === "sent") {
            setStatus("Payment confirmed. The store has received your order and delivery details by email.");
          } else if (result.vendor_notification_status === "failed") {
            setStatus("Payment confirmed and your order is saved. The store's email notice is delayed; your order remains available in My account. Keep your payment reference.");
          } else if (result.vendor_notification_status === "processing") {
            setStatus("Payment confirmed and your order is saved. The store is being notified by email.");
          } else {
            setStatus("Payment confirmed and your order is saved securely. You can review it from My account.");
          }
        } else if (result.payment_status === "failed") {
          setStatus("Paystack did not confirm this payment. You have not been charged for this JOVAN order. You can try checkout again.", true);
        } else {
          setStatus("Your payment is still processing. Do not pay again yet. Keep this reference and see the Support page for guidance if the status does not update.", true);
        }
      } catch (error) {
        console.error("Could not verify returned Paystack payment:", error.message);
        setStatus(error.message + " Keep this reference and see the Support page for guidance if needed.", true);
      }
    }).catch(function (error) {
      console.error("Could not initialize payment confirmation:", error.message);
      setStatus("JOVAN could not load your payment session. Keep the reference in the page URL and see the Support page for guidance.", true);
    });
  });
}());
