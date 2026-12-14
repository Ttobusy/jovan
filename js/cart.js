(function () {
  "use strict";
  const J = window.Jovan;
  const K = J.KEYS;
  let cart = [];
  let storeMap = new Map();
  let unavailable = new Set();
  let checkoutBlocked = false;
  let paystackAvailable = false;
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
    button.disabled = !cart.length || unavailableItems || hasUsd || checkoutBlocked || !paystackAvailable;
    button.textContent = "Pay securely with Paystack ↗";
    const manualButton = document.getElementById("cart-manual-transfer");
    if (manualButton) manualButton.disabled = !cart.length || unavailableItems || hasUsd || checkoutBlocked;
    const topTotal = document.getElementById("cart-top-total");
    const topVendor = document.getElementById("cart-top-vendor");
    if (topTotal) {
      const allNgN = cart.every(function (item) { return String(item.currency || "NGN").toUpperCase() === "NGN"; });
      topTotal.textContent = cart.length
        ? allNgN ? J.formatMoney(totalFor(cart), "NGN") : "Mixed currencies"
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
    const total = subtotal;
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
      '<div><dt>Delivery</dt><dd>Confirm with vendor</dd></div>' +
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

  async function createBankTransferOrders(transferTab) {
    const address = String(document.getElementById("cart-delivery").value || "").trim();
    if (!address) throw new Error("Enter a delivery address.");
    const supabase = await J.getSupabaseClient();
    if (!supabase) throw new Error("Bank-transfer checkout is not configured.");
    const storeIds = Array.from(new Set(cart.map(function (item) { return item.storeId; })));
    if (storeIds.length !== 1) throw new Error("Keep checkout to products from one store at a time.");
    const checkoutResult = await supabase.functions.invoke("jovan-checkout-payment", {
      body: {
        store_id: storeIds[0],
        items: cart.map(function (item) {
          return { product_id: item.productId, quantity: Number(item.quantity) || 1 };
        })
      }
    });
    if (checkoutResult.error) throw new Error(checkoutResult.error.message || "Secure checkout could not verify the vendor's details.");
    const checkoutData = checkoutResult.data;
    const payment = checkoutData && checkoutData.payment;
    const verifiedItems = checkoutData && Array.isArray(checkoutData.items) ? checkoutData.items : [];
    if (!payment || verifiedItems.length !== cart.length) throw new Error("Secure checkout returned incomplete store or product details.");
    cart = cart.map(function (item) {
      const verified = verifiedItems.find(function (entry) { return entry.product_id === item.productId; });
      if (!verified || verified.currency !== "NGN" || verified.quantity !== Number(item.quantity) ||
        !Number.isFinite(Number(verified.price)) || Number(verified.price) < 0) {
        throw new Error("A cart item changed during checkout. Refresh your cart and try again.");
      }
      item.name = verified.name;
      item.price = verified.price;
      item.currency = verified.currency;
      return item;
    });
    if (!J.setCart(cart, currentUser)) throw new Error("Could not save refreshed product prices. Your cart was kept.");
    const groups = new Map();
    cart.forEach(function (item) {
      const group = groups.get(item.vendorId) || { vendorId: item.vendorId, storeId: item.storeId, items: [], payment: payment };
      group.items.push(item);
      groups.set(item.vendorId, group);
    });
    const orders = Array.from(groups.values()).map(function (group) {
      const payment = group.payment;
      if (!payment || !payment.bank_name || !payment.account_name || !payment.account_number) {
        throw new Error("One vendor has not added complete bank-transfer details.");
      }
      const total = totalFor(group.items);
      const itemNames = group.items.map(function (item) { return item.name + " × " + item.quantity; }).join(", ");
      return {
        id: "o-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
        storeId: group.storeId,
        vendorId: group.vendorId,
        customerId: currentUser.id,
        customerName: currentUser.name,
        customerPhone: currentUser.phone,
        vendorName: group.items[0].storeName,
        vendorBankName: payment.bank_name,
        vendorAccountName: payment.account_name,
        vendorAccountNumber: payment.account_number,
        vendorEmail: payment.vendor_email || "",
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
    await insertSupabaseOrders(orders);
    orders.forEach(function (order) {
      J.addNotification(order.vendorId, "New customer order received!", currentUser.name + " placed a " + order.itemName + " order.", "order", { id: order.id });
      J.addNotification(currentUser.id, "Bank-transfer order created", "Pay the vendor account details shown on this page.", "order", { id: order.id });
    });
    const savedOrders = J.getOrders();
    const checkoutConfirmed = orders.every(function (order) {
      return savedOrders.some(function (saved) { return saved.id === order.id; });
    });
    if (checkoutConfirmed) {
      if (!J.setCart([], currentUser)) {
        throw new Error("Checkout was confirmed, but the cart could not be cleared. Your cart was kept.");
      }
      cart = [];
      renderCart();
    } else {
      throw new Error("Checkout was not confirmed. Your cart was kept so you can retry.");
    }
    const transferUrl = "transfer.html?order=" + encodeURIComponent(orders[0].id);
    if (transferTab) transferTab.location.href = transferUrl;
    else location.href = transferUrl;
  }

  async function checkout() {
    const button = document.getElementById("cart-checkout");
    button.disabled = true;
    try {
      const address = String(document.getElementById("cart-delivery").value || "").trim();
      if (address.length < 5) throw new Error("Enter a delivery address.");
      const supabase = await J.getSupabaseClient();
      if (!supabase) throw new Error("Secure sign-in is unavailable.");
      const sessionResult = await supabase.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      const session = sessionResult.data.session;
      if (!session || !session.access_token) throw new Error("Sign in again before paying.");
      const storeIds = Array.from(new Set(cart.map(function (item) { return item.storeId; })));
      if (storeIds.length !== 1) throw new Error("Keep checkout to products from one store at a time.");
      if (window.JovanAnalytics) window.JovanAnalytics.track("checkout_started", { store_id: storeIds[0] });
      const response = await fetch("/api/payments/initiate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + session.access_token
        },
        body: JSON.stringify({
          store_id: storeIds[0],
          items: cart.map(function (item) {
            return { product_id: item.productId, quantity: Number(item.quantity) || 1 };
          }),
          delivery_address: address,
          customer_name: currentUser.name || "",
          customer_phone: currentUser.phone || ""
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Paystack checkout could not start.");
      const checkoutUrl = new URL(result.authorization_url);
      if (checkoutUrl.protocol !== "https:" || !/(^|\.)paystack\.com$/i.test(checkoutUrl.hostname)) {
        throw new Error("The payment provider returned an unsafe checkout address.");
      }
      location.assign(checkoutUrl.href);
    } catch (error) {
      console.error("Could not complete JOVAN checkout:", error.message);
      J.toast(error.message || "Checkout could not be completed.", true);
    } finally {
      updateCheckoutButton();
    }
  }

  async function checkPaystackAvailability() {
    const status = document.getElementById("paystack-availability");
    try {
      const response = await fetch("/api/payments/availability", { headers: { "Accept": "application/json" } });
      const result = await response.json();
      paystackAvailable = response.ok && result.available === true;
      if (status) {
        status.textContent = paystackAvailable
          ? "Paystack checkout is ready. Choose card, bank transfer, or USSD on the secure payment page."
          : "Online payments are being configured. You can use the clearly labeled direct bank-transfer fallback.";
      }
    } catch (error) {
      paystackAvailable = false;
      if (status) status.textContent = "Online payment status could not be confirmed. Use the direct bank-transfer fallback only if you are comfortable paying the vendor directly.";
      console.error("Could not check Paystack availability:", error.message);
    }
    updateCheckoutButton();
  }

  function checkoutByManualTransfer() {
    const button = document.getElementById("cart-manual-transfer");
    if (!button) return;
    button.disabled = true;
    const transferTab = window.open("transfer.html?order=pending", "_blank");
    createBankTransferOrders(transferTab).catch(function (error) {
      if (transferTab) transferTab.close();
      console.error("Could not complete direct bank-transfer checkout:", error.message);
      J.toast(error.message || "Bank-transfer checkout could not be completed.", true);
    }).finally(updateCheckoutButton);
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
      document.getElementById("cart-manual-transfer").addEventListener("click", checkoutByManualTransfer);
      checkPaystackAvailability();
    });
  });
}());
