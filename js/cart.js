(function () {
  "use strict";
  const J = window.Jovan;
  const K = J.KEYS;
  const deliveryFee = Math.max(0, Math.round(Number(window.JOVAN_DELIVERY_FEE_NGN || 0) * 100));
  let cart = [];
  let storeMap = new Map();
  let unavailable = new Set();
  let checkoutBlocked = false;
  let currentUser = null;

  function totalFor(items) {
    return items.reduce(function (total, item) {
      return total + (Number(item.price) || 0) * (Number(item.quantity) || 0);
    }, 0);
  }

  function updateCheckoutButton() {
    const button = document.getElementById("cart-checkout");
    if (!button) return;
    const hasUsd = cart.some(function (item) { return String(item.currency || "NGN").toUpperCase() !== "NGN"; });
    const unavailableItems = cart.some(function (item) { return unavailable.has(item.storeId + ":" + item.productId); });
    button.disabled = !cart.length || unavailableItems || hasUsd || checkoutBlocked;
    button.textContent = "Create bank-transfer orders ↗";
    const topTotal = document.getElementById("cart-top-total");
    const topVendor = document.getElementById("cart-top-vendor");
    if (topTotal) {
      const allNgN = cart.every(function (item) { return String(item.currency || "NGN").toUpperCase() === "NGN"; });
      topTotal.textContent = cart.length
        ? allNgN ? J.formatMoney(totalFor(cart) + (deliveryFee / 100), "NGN") : "Mixed currencies"
        : "₦0";
    }
    if (topVendor) {
      const vendor = cart[0];
      topVendor.textContent = vendor
        ? "Checkout for " + vendor.storeName + " · " + cart.reduce(function (count, item) { return count + (Number(item.quantity) || 0); }, 0) + " item" + (cart.reduce(function (count, item) { return count + (Number(item.quantity) || 0); }, 0) === 1 ? "" : "s")
        : "Add a product to start checkout.";
    }
  }

  function renderSummary() {
    const summary = document.getElementById("cart-summary");
    if (!summary) return;
    const subtotal = totalFor(cart);
    const allNgN = cart.every(function (item) { return String(item.currency || "NGN").toUpperCase() === "NGN"; });
    const total = subtotal + (deliveryFee / 100);
    const vendorTotals = new Map();
    cart.forEach(function (item) {
      const vendor = vendorTotals.get(item.vendorId) || {
        name: item.storeName || "JOVAN vendor",
        amount: 0
      };
      vendor.amount += (Number(item.price) || 0) * (Number(item.quantity) || 0);
      vendorTotals.set(item.vendorId, vendor);
    });
    const vendorRows = Array.from(vendorTotals.values()).map(function (vendor) {
      return '<div><dt>' + J.escapeHtml(vendor.name) + '</dt><dd>' + (allNgN ? J.escapeHtml(J.formatMoney(vendor.amount, "NGN")) : "Direct transfer") + '</dd></div>';
    }).join("");
    summary.innerHTML =
      '<div><dt>Items</dt><dd>' + cart.reduce(function (count, item) { return count + (Number(item.quantity) || 0); }, 0) + '</dd></div>' +
      '<div><dt>Subtotal</dt><dd>' + (allNgN ? J.formatMoney(subtotal, "NGN") : "Mixed currencies") + '</dd></div>' +
      vendorRows +
      '<div><dt>Delivery fee</dt><dd>' + (allNgN ? J.formatMoney(deliveryFee / 100, "NGN") : "Set by transfer") + '</dd></div>' +
      '<div class="cart-summary-total"><dt>Total</dt><dd>' + (allNgN ? J.formatMoney(total, "NGN") : "Use direct transfer") + '</dd></div>';
  }

  function renderCart() {
    const root = document.getElementById("cart-items");
    if (!root) return;
    if (!cart.length) {
      root.innerHTML = '<div class="cart-empty"><strong>Your cart is ready for a find.</strong><p>Browse JOVAN stores and add products to build a multi-store checkout.</p><a class="button button-primary" href="marketplace.html">Explore the marketplace ↗</a></div>';
      renderSummary();
      updateCheckoutButton();
      return;
    }
    const rows = cart.map(function (item) {
      const key = item.storeId + ":" + item.productId;
      const missing = unavailable.has(key);
      const store = storeMap.get(item.storeId);
      const storeName = store && store.store_data ? store.store_data.name : item.storeName;
      return '<article class="cart-item' + (missing ? " is-unavailable" : "") + '" data-cart-key="' + J.escapeHtml(key) + '">' +
        '<div><span class="cart-store-name">' + J.escapeHtml(storeName || "JOVAN store") + '</span><h3>' + J.escapeHtml(item.name) + '</h3><p>' + J.escapeHtml(J.formatMoney(item.price, item.currency)) + ' each</p>' + (missing ? '<small>This item is no longer available. Remove it before checkout.</small>' : '') + '</div>' +
        '<div class="cart-item-actions"><div class="cart-quantity" aria-label="Quantity for ' + J.escapeHtml(item.name) + '"><button type="button" data-cart-decrease="' + J.escapeHtml(key) + '" aria-label="Decrease quantity">−</button><span>' + (Number(item.quantity) || 1) + '</span><button type="button" data-cart-increase="' + J.escapeHtml(key) + '" aria-label="Increase quantity">＋</button></div><strong>' + J.escapeHtml(J.formatMoney((Number(item.price) || 0) * (Number(item.quantity) || 1), item.currency)) + '</strong><button type="button" class="cart-remove" data-cart-remove="' + J.escapeHtml(key) + '">Remove</button></div>' +
        '</article>';
    }).join("");
    root.innerHTML = rows;
    root.querySelectorAll("[data-cart-increase]").forEach(function (button) {
      button.addEventListener("click", function () { changeQuantity(button.dataset.cartIncrease, 1); });
    });
    root.querySelectorAll("[data-cart-decrease]").forEach(function (button) {
      button.addEventListener("click", function () { changeQuantity(button.dataset.cartDecrease, -1); });
    });
    root.querySelectorAll("[data-cart-remove]").forEach(function (button) {
      button.addEventListener("click", function () { removeItem(button.dataset.cartRemove); });
    });
    renderSummary();
    updateCheckoutButton();
  }

  function changeQuantity(key, delta) {
    const item = cart.find(function (entry) { return entry.storeId + ":" + entry.productId === key; });
    if (!item) return;
    item.quantity = Math.max(1, Math.min(99, (Number(item.quantity) || 1) + delta));
    J.setCart(cart, currentUser);
    renderCart();
  }

  function removeItem(key) {
    cart = cart.filter(function (entry) { return entry.storeId + ":" + entry.productId !== key; });
    J.setCart(cart, currentUser);
    renderCart();
  }

  async function loadCurrentStoreData() {
    if (!cart.length) return;
    const supabase = await J.getSupabaseClient();
    if (!supabase) return;
    const ids = Array.from(new Set(cart.map(function (item) { return item.storeId; })));
    let result = await supabase.from("jovan_public_stores")
      .select("store_id,owner_id,store_data,deleted_at")
      .in("store_id", ids);
    if (result.error && /column .*deleted_at does not exist/i.test(result.error.message || "")) {
      result = await supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_data")
        .in("store_id", ids);
    }
    if (result.error) throw result.error;
    const firstVendorId = cart[0] && cart[0].vendorId;
    const mixedVendorCart = cart.some(function (item) { return item.vendorId !== firstVendorId; });
    if (mixedVendorCart) {
      cart = cart.filter(function (item) { return item.vendorId === firstVendorId; });
      J.setCart(cart, currentUser);
      const resultNotice = document.getElementById("cart-payment-result");
      if (resultNotice) {
        resultNotice.classList.remove("hidden");
        resultNotice.innerHTML = '<strong>One vendor per cart.</strong><span>We kept only ' + J.escapeHtml(cart[0] && cart[0].storeName || "your current vendor") + "’s products so payment can reach the right vendor.</span>";
      }
    }
    storeMap = new Map((result.data || []).filter(function (row) {
      return row && row.store_id && !row.deleted_at;
    }).map(function (row) { return [row.store_id, row]; }));
    cart.forEach(function (item) {
      const row = storeMap.get(item.storeId);
      const product = row && row.store_data && Array.isArray(row.store_data.products)
        ? row.store_data.products.find(function (entry) { return entry && entry.id === item.productId; })
        : null;
      if (!row || !product || product.kind === "service") {
        unavailable.add(item.storeId + ":" + item.productId);
        return;
      }
      item.name = product.name;
      item.price = Number(product.price) || 0;
      item.currency = product.currency || "NGN";
      item.storeName = row.store_data.name;
      item.vendorId = row.owner_id;
      const stock = product.stock == null ? null : Number(product.stock);
      if (stock !== null && stock < item.quantity) unavailable.add(item.storeId + ":" + item.productId);
    });
    checkoutBlocked = false;
    J.setCart(cart, currentUser);
  }

  async function insertSupabaseOrders(orders) {
    const supabase = await J.getSupabaseClient();
    if (!supabase) return [];
    const failures = [];
    for (let index = 0; index < orders.length; index += 1) {
      const order = orders[index];
      const customerDetail = [
        "Name: " + order.customerName,
        "Phone: " + order.customerPhone,
        "Address: " + order.delivery
      ].join("\n");
      const result = await supabase.from("orders").insert({
        "customer detail": customerDetail,
        delivery_address: order.delivery,
        status: order.status
      });
      if (result.error) failures.push(result.error.message);
    }
    return failures;
  }

  async function createBankTransferOrders() {
    const address = String(document.getElementById("cart-delivery").value || "").trim();
    if (!address) throw new Error("Enter a delivery address.");
    const supabase = await J.getSupabaseClient();
    if (!supabase) throw new Error("Bank-transfer checkout is not configured.");
    const storeIds = Array.from(new Set(cart.map(function (item) { return item.storeId; })));
    let result = await supabase.from("jovan_store_payment_details")
      .select("store_id,bank_name,account_name,account_number,vendor_email")
      .in("store_id", storeIds);
    if (result.error && /column .*vendor_email does not exist/i.test(result.error.message || "")) {
      result = await supabase.from("jovan_store_payment_details")
        .select("store_id,bank_name,account_name,account_number")
        .in("store_id", storeIds);
    }
    if (result.error) throw result.error;
    const paymentMap = new Map((result.data || []).map(function (item) { return [item.store_id, item]; }));
    const groups = new Map();
    cart.forEach(function (item) {
      const group = groups.get(item.vendorId) || { vendorId: item.vendorId, storeId: item.storeId, items: [], payment: paymentMap.get(item.storeId) };
      group.items.push(item);
      groups.set(item.vendorId, group);
    });
    const instructions = [];
    const orders = Array.from(groups.values()).map(function (group) {
      const payment = group.payment;
      if (!payment || !payment.bank_name || !payment.account_name || !payment.account_number) {
        throw new Error("One vendor has not added complete bank-transfer details.");
      }
      const total = totalFor(group.items);
      const itemNames = group.items.map(function (item) { return item.name + " × " + item.quantity; }).join(", ");
      instructions.push({
        vendor: group.items[0].storeName,
        bankName: payment.bank_name,
        accountName: payment.account_name,
        accountNumber: payment.account_number,
        vendorEmail: payment.vendor_email || "",
        total: total
      });
      return {
        id: "o-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
        storeId: group.storeId,
        vendorId: group.vendorId,
        customerId: currentUser.id,
        customerName: currentUser.name,
        customerPhone: currentUser.phone,
        delivery: address,
        itemId: group.items[0].productId,
        itemName: itemNames,
        quantity: group.items.reduce(function (sum, item) { return sum + item.quantity; }, 0),
        total: total,
        currency: "NGN",
        paymentStatus: "Awaiting bank transfer",
        paymentMethod: "Bank transfer",
        status: "Pending",
        createdAt: new Date().toISOString()
      };
    });
    const existing = J.getOrders();
    if (!J.write(K.orders, orders.concat(existing))) throw new Error("Could not save your bank-transfer orders. Your cart was kept.");
    await J.flush();
    const failures = await insertSupabaseOrders(orders);
    orders.forEach(function (order) {
      J.addNotification(order.vendorId, "New customer order received!", currentUser.name + " placed a " + order.itemName + " order.", "order", { id: order.id });
      J.addNotification(currentUser.id, "Bank-transfer order created", "Pay the vendor account details shown on this page.", "order", { id: order.id });
    });
    const savedOrders = J.getOrders();
    const checkoutConfirmed = orders.every(function (order) {
      return savedOrders.some(function (saved) { return saved.id === order.id; });
    });
    if (checkoutConfirmed) {
      J.setCart([], currentUser);
      cart = [];
      renderCart();
    } else {
      throw new Error("Checkout was not confirmed. Your cart was kept so you can retry.");
    }
    const instructionsRoot = document.getElementById("bank-transfer-instructions");
    const verificationRoot = document.getElementById("payment-verification");
    const verificationForm = document.getElementById("payment-verification-form");
    instructionsRoot.classList.remove("hidden");
    instructionsRoot.innerHTML = '<strong>Complete your bank transfer</strong>' +
      instructions.map(function (entry) {
        return '<div><b>' + J.escapeHtml(entry.vendor || "JOVAN vendor") + '</b><span>Amount: ' + J.escapeHtml(J.formatMoney(entry.total, "NGN")) + '</span><span>Bank: ' + J.escapeHtml(entry.bankName) + '</span><span>Account name: ' + J.escapeHtml(entry.accountName) + '</span><span>Account number: ' + J.escapeHtml(entry.accountNumber) + '</span></div>';
      }).join("") +
      (failures.length ? '<p>JOVAN could not save every Supabase order; your local orders remain available.</p>' : '<p>JOVAN does not verify bank transfers. Confirm payment directly with each vendor.</p>');
    if (verificationRoot && verificationForm && orders.length) {
      const order = orders[0];
      verificationForm.dataset.vendorId = order.vendorId;
      verificationForm.dataset.orderId = order.id;
      verificationForm.dataset.storeId = order.storeId;
      verificationForm.dataset.storeName = instructions[0] && instructions[0].vendor || "JOVAN vendor";
      verificationForm.dataset.amount = String(order.total);
      verificationForm.dataset.currency = order.currency;
      verificationForm.dataset.delivery = order.delivery;
      verificationForm.dataset.vendorEmail = instructions[0] && instructions[0].vendorEmail || "";
      verificationForm.elements.email.value = currentUser.email || "";
      verificationForm.elements.phone.value = currentUser.phone || "";
      verificationForm.elements.transferTime.value = new Date().toISOString().slice(0, 16);
      verificationRoot.classList.remove("hidden");
      verificationRoot.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function sendPaymentVerification(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    const status = document.getElementById("payment-verification-status");
    if (!form.reportValidity()) return;
    submit.disabled = true;
    status.textContent = "Opening your email app...";
    try {
      const data = new FormData(form);
      const transferTime = String(data.get("transferTime") || "").trim();
      const vendorEmail = String(form.dataset.vendorEmail || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vendorEmail)) {
        throw new Error("This vendor has not added a valid email for payment verification.");
      }
      const email = String(data.get("email") || "").trim();
      const phone = String(data.get("phone") || "").trim();
      const accountNumber = String(data.get("accountNumber") || "").trim();
      const accountName = String(data.get("accountName") || "").trim();
      const bankAccount = String(data.get("bankAccount") || "").trim();
      const transferReference = String(data.get("transferReference") || "").trim();
      const subject = "JOVAN payment verification - " + transferReference;
      const body = [
        "JOVAN PAYMENT VERIFICATION",
        "",
        "Store: " + form.dataset.storeName,
        "Order: " + form.dataset.orderId,
        "Amount: " + (form.dataset.currency || "NGN") + " " + J.formatMoney(Number(form.dataset.amount) || 0, form.dataset.currency || "NGN"),
        "Delivery: " + form.dataset.delivery,
        "",
        "ACCOUNT NUMBER: " + accountNumber,
        "ACCOUNT NAME: " + accountName,
        "BANK ACCOUNT: " + bankAccount,
        "EMAIL: " + email,
        "PHONE NUMBER: " + phone,
        "TIME OF TRANSFER: " + transferTime,
        "TRANSFER REFERENCE: " + transferReference,
        "",
        "JOVAN does not verify bank transfers. Please confirm this payment with your bank before fulfilling the order."
      ].join("\n");
      const mailto = "mailto:" + vendorEmail
        + "?subject=" + encodeURIComponent(subject)
        + "&body=" + encodeURIComponent(body);
      window.location.href = mailto;
      const orders = J.getOrders();
      const order = orders.find(function (item) { return item.id === form.dataset.orderId; });
      if (order) {
        order.paymentStatus = "Verification submitted";
        order.verificationSubmittedAt = new Date().toISOString();
        order.verificationReference = String(data.get("transferReference") || "").trim();
        if (!J.write(K.orders, orders)) throw new Error("The vendor was emailed, but your local order status could not be updated.");
        await J.flush();
      }
      J.addNotification(form.dataset.vendorId, "Payment verification composed", currentUser.name + " opened a transfer verification email for " + form.dataset.storeName + ".", "payment", { id: form.dataset.orderId });
      J.addNotification(currentUser.id, "Payment verification email opened", "Review and send the email from your email app. The vendor must confirm payment.", "payment", { id: form.dataset.orderId });
      status.textContent = "Your email app should now open with the vendor’s address and transfer details.";
      submit.textContent = "Email composer opened ✓";
      submit.disabled = true;
    } catch (error) {
      console.error("Could not send payment verification:", error.message);
      status.textContent = error.message || "The verification email could not be composed.";
      submit.disabled = false;
    }
  }

  async function checkout() {
    const button = document.getElementById("cart-checkout");
    button.disabled = true;
    try {
      await createBankTransferOrders();
    } catch (error) {
      console.error("Could not complete JOVAN checkout:", error.message);
      J.toast(error.message || "Checkout could not be completed.", true);
    } finally {
      updateCheckoutButton();
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(async function () {
      currentUser = J.currentUser();
      if (!currentUser) {
        location.href = "auth.html?mode=login&next=cart.html";
        return;
      }
      cart = J.getCart(currentUser);
      const delivery = document.getElementById("cart-delivery");
      delivery.value = currentUser.delivery || "";
      try {
        await loadCurrentStoreData();
      } catch (error) {
        checkoutBlocked = true;
        console.error("Could not refresh cart store data:", error.message);
        J.toast("The latest store details could not be loaded. Checkout is paused until they can be confirmed.", true);
      }
      renderCart();
      document.getElementById("cart-checkout").addEventListener("click", checkout);
      const verificationForm = document.getElementById("payment-verification-form");
      verificationForm.addEventListener("submit", sendPaymentVerification);
    });
  });
}());
