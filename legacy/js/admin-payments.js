(function () {
  "use strict";

  const status = document.getElementById("admin-payments-status");
  const root = document.getElementById("admin-payment-cases");
  const money = function (kobo) {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(kobo || 0) / 100);
  };

  async function getSession() {
    const client = await window.Jovan.getSupabaseClient();
    if (!client) throw new Error("Supabase authentication is not configured.");
    const result = await client.auth.getSession();
    if (result.error) throw result.error;
    const session = result.data.session;
    if (!session) throw new Error("Sign in with an authorized JOVAN administrator account.");
    const userResult = await client.auth.getUser();
    if (userResult.error) throw userResult.error;
    const metadata = userResult.data.user && userResult.data.user.app_metadata || {};
    if (metadata.role !== "admin" && metadata.is_admin !== true) {
      throw new Error("This page is restricted to authorized JOVAN administrators.");
    }
    return session;
  }

  async function api(session, method, body) {
    const response = await fetch("/api/payments/orders", {
      method: method,
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + session.access_token,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Payment service could not complete the request.");
    return result;
  }

  function textElement(tag, text, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  async function takeAction(session, order, action, decision) {
    const message = action === "admin_refund" || decision === "refund"
      ? "Submit a full refund through Paystack? This cannot be undone from JOVAN."
      : "Resolve this case and continue the vendor payout?";
    if (!window.confirm(message)) return;
    try {
      await api(session, "POST", {
        action: action,
        order_id: order.id,
        decision: decision
      });
      status.textContent = "Case updated. Paystack may take time to confirm a refund or transfer.";
      await loadCases(session);
    } catch (error) {
      status.textContent = error.message;
    }
  }

  async function loadCases(session) {
    const result = await api(session, "GET");
    root.replaceChildren();
    if (!result.orders.length) {
      root.appendChild(textElement("p", "No open disputes or pending refund cases."));
      return;
    }
    result.orders.forEach(function (order) {
      const card = document.createElement("article");
      card.className = "payment-order-card";
      card.appendChild(textElement("h2", (Array.isArray(order.items) ? order.items : [])
        .map(function (item) { return String(item.name || "Product") + " × " + Number(item.quantity || 0); })
        .join(", ") || "Order"));
      card.appendChild(textElement("p", money(order.amount_kobo) + " · " + order.payment_status + " · " + order.fulfillment_status));
      card.appendChild(textElement("p", "Reference: " + order.reference));
      card.appendChild(textElement("p", "Customer: " + order.customer_name + " · " + order.customer_email + " · " + order.customer_phone));
      card.appendChild(textElement("p", "Vendor account: " + order.vendor_id + " · Store: " + order.store_id));
      card.appendChild(textElement("p", "Delivery: " + order.delivery_address));
      card.appendChild(textElement("p", "Reason: " + (order.dispute_reason || "Refund awaiting provider confirmation")));
      if (order.vendor_response) card.appendChild(textElement("p", "Vendor response: " + order.vendor_response));
      const actions = document.createElement("div");
      actions.className = "payment-order-actions";
      if (order.dispute_status === "open" && order.payment_status === "paid") {
        const refund = textElement("button", "Approve full refund", "button button-outline");
        refund.type = "button";
        refund.addEventListener("click", function () {
          takeAction(session, order, "resolve_dispute", "refund");
        });
        actions.appendChild(refund);
        [["release", "Release payout"], ["reject", "Reject claim / resume payout"]].forEach(function (choice) {
          const button = textElement("button", choice[1], "button button-primary");
          button.type = "button";
          button.addEventListener("click", function () {
            takeAction(session, order, "resolve_dispute", choice[0]);
          });
          actions.appendChild(button);
        });
      } else {
        card.appendChild(textElement("p", "Refund is pending with Paystack. Check the provider dashboard and webhook status; do not submit a second refund."));
      }
      if (actions.childElementCount) card.appendChild(actions);
      root.appendChild(card);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    getSession().then(function (session) {
      status.textContent = "Authorized. Showing private payment cases.";
      return loadCases(session).catch(function (error) { status.textContent = error.message; });
    }).catch(function (error) {
      status.textContent = error.message;
      root.replaceChildren();
    });
  });
}());
