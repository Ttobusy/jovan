"use strict";

const { siteUrl } = require("../../payments");

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
}

function storeNameFrom(row) {
  const data = row && row.store_data && typeof row.store_data === "object" ? row.store_data : {};
  return String(row && row.store_name || data.name || data.storeName || "JOVAN store")
    .replace(/[\r\n]+/g, " ").trim().slice(0, 120);
}

function money(kobo, currency) {
  const amount = Number(kobo);
  if (!Number.isSafeInteger(amount) || amount < 0) return "Amount unavailable";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: currency || "NGN",
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

function buildVendorOrderEmail(order, storeName, storeUrl) {
  const safeStoreName = String(storeName || "JOVAN store").replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  const vendorManagedPayment = order.payment_method && order.payment_method !== "jovan_paystack";
  const confirmation = vendorManagedPayment
    ? "The vendor marked this customer-reported payment as received. JOVAN did not process or independently verify it. Confirm the funds in your own Paystack account or bank before fulfilling the order."
    : "Payment has been confirmed by Paystack. Please contact the customer to confirm delivery arrangements.";
  const totalLabel = vendorManagedPayment ? "Order total (vendor-confirmed)" : "Total paid";
  const items = (Array.isArray(order.items) ? order.items : []).map(function (item) {
    const name = String(item && item.name || "Product").slice(0, 160);
    const quantity = Number(item && item.quantity) || 0;
    const lineTotal = money(item && item.line_total_kobo, order.currency);
    return {
      name: name,
      quantity: quantity,
      lineTotal: lineTotal,
      html: "<li>" + escapeHtml(name) + " × " + quantity + " — " + escapeHtml(lineTotal) + "</li>",
      text: name + " × " + quantity + " — " + lineTotal,
    };
  });
  const customerName = String(order.customer_name || "Customer").slice(0, 160);
  const customerEmail = String(order.customer_email || "").slice(0, 320);
  const customerPhone = String(order.customer_phone || "Not provided").slice(0, 40);
  const deliveryAddress = String(order.delivery_address || "Not provided").slice(0, 1000);
  const total = money(order.amount_kobo, order.currency);
  const reference = String(order.reference || "").slice(0, 120);
  const html = "<h1>" + (vendorManagedPayment ? "Vendor-confirmed order for " : "Verified JOVAN order for ") + escapeHtml(safeStoreName) + "</h1>" +
    "<p>" + escapeHtml(confirmation) + "</p>" +
    "<h2>Items</h2><ul>" + items.map((item) => item.html).join("") + "</ul>" +
    "<p><strong>" + escapeHtml(totalLabel) + ":</strong> " + escapeHtml(total) + "<br>" +
    "<strong>Order reference:</strong> " + escapeHtml(reference) + "</p>" +
    "<h2>Customer and delivery details</h2><p>" + escapeHtml(customerName) + "<br>" +
    escapeHtml(customerEmail) + "<br>" + escapeHtml(customerPhone) + "<br>" +
    escapeHtml(deliveryAddress).replace(/\n/g, "<br>") + "</p>" +
    '<p><a href="' + escapeHtml(storeUrl) + '">Open your JOVAN store</a></p>' +
    "<p>Do not request card details or one-time security codes from the customer.</p>";
  const text = (vendorManagedPayment ? "Vendor-confirmed order for " : "Verified JOVAN order for ") + safeStoreName + "\n" +
    confirmation + "\n\nItems:\n" + items.map((item) => item.text).join("\n") +
    "\n\n" + totalLabel + ": " + total + "\nOrder reference: " + reference +
    "\n\nCustomer: " + customerName + "\nEmail: " + customerEmail +
    "\nPhone: " + customerPhone + "\nDelivery address: " + deliveryAddress +
    "\n\nStore: " + storeUrl +
    "\n\nDo not request card details or one-time security codes from the customer.";
  return {
    subject: ((vendorManagedPayment ? "New vendor-confirmed order for " : "New verified order for ") + safeStoreName).slice(0, 180),
    html: html,
    text: text,
    replyTo: customerEmail,
  };
}

async function updateNotification(admin, orderId, changes) {
  const result = await admin.from("jovan_vendor_order_email_notifications")
    .update(Object.assign({}, changes, { updated_at: new Date().toISOString() }))
    .eq("order_id", orderId).eq("status", "processing").select("order_id").maybeSingle();
  if (result.error || !result.data) {
    throw new Error("Could not save the vendor order email status.");
  }
}

async function sendVendorOrderNotification(orderId, admin) {
  const orderResult = await admin.from("jovan_payment_orders")
    .select("id,reference,store_id,vendor_id,customer_name,customer_email,customer_phone,delivery_address,items,amount_kobo,currency,payment_status,payment_method,vendor_payment_status")
    .eq("id", orderId).maybeSingle();
  if (orderResult.error) throw new Error("Could not load the paid order for vendor email.");
  const order = orderResult.data;
  const vendorManagedConfirmed = order && order.payment_method !== "jovan_paystack" &&
    order.vendor_payment_status === "vendor_confirmed";
  if (!order || (order.payment_status !== "paid" && !vendorManagedConfirmed)) {
    return { status: "pending", store_name: null, store_url: null };
  }

  const storeResult = await admin.from("jovan_public_stores")
    .select("store_id,store_name,store_data,owner_id")
    .eq("store_id", order.store_id).is("deleted_at", null).maybeSingle();
  if (storeResult.error || !storeResult.data || storeResult.data.owner_id !== order.vendor_id) {
    throw new Error("Could not confirm the paid order's store owner.");
  }
  const storeName = storeNameFrom(storeResult.data);
  const storeUrl = siteUrl() + "/stores/" + encodeURIComponent(order.store_id);
  const claimed = await admin.rpc("jovan_claim_vendor_order_notification", { p_order_id: order.id });
  if (claimed.error) throw new Error("Could not claim the vendor order email.");
  if (!claimed.data) {
    const current = await admin.from("jovan_vendor_order_email_notifications")
      .select("status").eq("order_id", order.id).maybeSingle();
    if (current.error) throw new Error("Could not load vendor order email status.");
    return { status: current.data && current.data.status || "processing", store_name: storeName, store_url: storeUrl };
  }

  try {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.JOVAN_EMAIL_FROM;
    if (!apiKey || !from) throw new Error("Vendor order email is not configured. Set RESEND_API_KEY and JOVAN_EMAIL_FROM in Vercel.");
    const vendor = await admin.auth.admin.getUserById(order.vendor_id);
    const vendorEmail = vendor.data && vendor.data.user && vendor.data.user.email;
    if (vendor.error || !vendorEmail) throw new Error("Could not find an email address for this store's vendor.");
    const message = buildVendorOrderEmail(order, storeName, storeUrl);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "jovan-order-notice-" + order.id,
      },
      body: JSON.stringify({
        from: from,
        to: [vendorEmail],
        reply_to: message.replyTo,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
    if (!response.ok) throw new Error("Resend could not deliver the vendor order email (HTTP " + response.status + ").");
    const sent = await response.json();
    if (!sent || typeof sent.id !== "string") throw new Error("Resend did not confirm delivery of the vendor order email.");
    await updateNotification(admin, order.id, { status: "sent", sent_at: new Date().toISOString(), last_error: null });
    return { status: "sent", store_name: storeName, store_url: storeUrl };
  } catch (error) {
    try {
      await updateNotification(admin, order.id, {
        status: "failed",
        last_error: String(error.message || "Email delivery failed.").slice(0, 500),
      });
    } catch (statusError) {
      console.error("Could not record vendor order email failure:", statusError.message);
    }
    error.store_name = storeName;
    error.store_url = storeUrl;
    throw error;
  }
}

module.exports = {
  buildVendorOrderEmail,
  sendVendorOrderNotification,
  storeNameFrom,
};
