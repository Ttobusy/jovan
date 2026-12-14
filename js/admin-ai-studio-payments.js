(function () {
  "use strict";

  const status = document.getElementById("admin-ai-payments-status");
  const root = document.getElementById("admin-ai-payment-requests");
  const refresh = document.getElementById("admin-ai-payments-refresh");
  let session = null;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function money(kobo) {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0,
    }).format(Number(kobo || 0) / 100);
  }

  function date(value) {
    const parsed = value ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toLocaleString() : "Not available";
  }

  async function getSession() {
    const client = await window.Jovan.getSupabaseClient();
    if (!client) throw new Error("Supabase authentication is not configured.");
    const result = await client.auth.getSession();
    if (result.error) throw result.error;
    session = result.data.session;
    if (!session) throw new Error("Sign in with an authorized JOVAN administrator account.");
    const userResult = await client.auth.getUser();
    if (userResult.error) throw userResult.error;
    const metadata = userResult.data.user && userResult.data.user.app_metadata || {};
    if (metadata.role !== "admin" && metadata.is_admin !== true) {
      throw new Error("This page is restricted to authorized JOVAN administrators.");
    }
  }

  async function api(action, reference) {
    const response = await fetch("/api/ai-studio", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + session.access_token,
      },
      body: JSON.stringify({ action: action, ...(reference ? { reference: reference } : {}) }),
    });
    let result;
    try {
      result = await response.json();
    } catch (_) {
      throw new Error("AI Studio returned an unreadable response. Try again.");
    }
    if (!response.ok) throw new Error(result.error || "The payment action could not be completed.");
    return result;
  }

  async function review(payment, decision) {
    const approved = decision === "confirm";
    const prompt = approved
      ? "Confirm that you checked OPay and verified this ₦9,500 payment before activating Studio Plus?"
      : "Reject this submitted transfer reference? The vendor will need to start a new payment request.";
    if (!window.confirm(prompt)) return;
    try {
      await api("admin_payment_" + decision, payment.reference);
      status.textContent = approved
        ? "Payment verified and Studio Plus activated for one month."
        : "Payment request rejected.";
      await loadRequests();
    } catch (error) {
      status.textContent = error.message;
    }
  }

  async function loadRequests() {
    refresh.disabled = true;
    try {
      const result = await api("admin_payment_list");
      root.replaceChildren();
      if (!Array.isArray(result.payments) || !result.payments.length) {
        root.appendChild(element("p", "No submitted AI Studio transfers are awaiting review."));
        status.textContent = "Authorized. Payment review queue is up to date.";
        return;
      }
      result.payments.forEach(function (payment) {
        const card = element("article", null, "payment-order-card");
        card.appendChild(element("h2", "Studio Plus · " + money(payment.amount_kobo)));
        card.appendChild(element("p", "Vendor: " + (payment.vendor_email || "Email unavailable")));
        card.appendChild(element("p", "JOVAN reference: " + payment.reference));
        card.appendChild(element("p", "OPay transfer reference: " + (payment.transfer_reference || "Not provided")));
        card.appendChild(element("p", "Submitted: " + date(payment.submitted_at)));
        const actions = element("div", null, "payment-order-actions");
        const approve = element("button", "Verify and activate", "button button-primary");
        approve.type = "button";
        approve.addEventListener("click", function () { review(payment, "confirm"); });
        const reject = element("button", "Reject transfer", "button button-outline");
        reject.type = "button";
        reject.addEventListener("click", function () { review(payment, "reject"); });
        actions.appendChild(approve);
        actions.appendChild(reject);
        card.appendChild(actions);
        root.appendChild(card);
      });
      status.textContent = result.payments.length + " submitted payment" +
        (result.payments.length === 1 ? "" : "s") + " awaiting verification.";
    } catch (error) {
      root.replaceChildren();
      status.textContent = error.message;
    } finally {
      refresh.disabled = false;
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    getSession().then(loadRequests).catch(function (error) {
      status.textContent = error.message;
      root.replaceChildren();
    });
    refresh.addEventListener("click", loadRequests);
  });
}());
