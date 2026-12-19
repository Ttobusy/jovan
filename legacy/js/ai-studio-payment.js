(function () {
  "use strict";

  const J = window.Jovan;
  const status = document.getElementById("ai-payment-status");
  const panel = document.getElementById("ai-payment-panel");
  const login = document.getElementById("ai-payment-login");
  const studioLink = document.getElementById("ai-payment-studio");
  let session = null;
  let paymentReference = "";

  function setStatus(message, isError) {
    status.textContent = message;
    status.classList.toggle("is-error", Boolean(isError));
  }

  function money(kobo) {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0,
    }).format(Number(kobo) / 100);
  }

  async function callApi(action, values) {
    const response = await fetch("/api/ai-studio", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + session.access_token,
      },
      body: JSON.stringify(Object.assign({ action: action }, values || {})),
    });
    let result;
    try {
      result = await response.json();
    } catch (_) {
      throw new Error("JOVAN returned an unreadable payment response. Try again.");
    }
    if (!response.ok) throw new Error(result.error || "The payment request could not be completed.");
    return result;
  }

  function createText(tag, text, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function setQueryReference(reference) {
    paymentReference = reference;
    const url = new URL(location.href);
    url.searchParams.set("reference", reference);
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }

  function paymentDetails(payment, instructions) {
    const details = document.createElement("dl");
    details.className = "ai-payment-details";

    const addRow = function (label, value, copyable) {
      const row = document.createElement("div");
      const term = createText("dt", label);
      const definition = document.createElement("dd");
      const valueNode = createText("span", value);
      definition.appendChild(valueNode);
      if (copyable) {
        const copy = createText("button", "Copy", "button button-outline");
        copy.type = "button";
        copy.addEventListener("click", async function () {
          try {
            await navigator.clipboard.writeText(value);
            setStatus(label + " copied.", false);
          } catch (_) {
            setStatus("Copy is unavailable in this browser. Select and copy the " + label.toLowerCase() + " manually.", true);
          }
        });
        definition.appendChild(copy);
      }
      row.appendChild(term);
      row.appendChild(definition);
      details.appendChild(row);
    };

    addRow("Amount", money(payment.amountKobo), false);
    addRow("Payment provider", instructions.provider, false);
    addRow("Account number", instructions.accountNumber, true);
    return details;
  }

  function renderPayment(payment, instructions) {
    panel.replaceChildren();
    panel.classList.remove("hidden");
    studioLink.classList.add("hidden");
    const plan = document.createElement("div");
    plan.className = "ai-payment-plan";
    plan.appendChild(createText("strong", "Studio Plus"));
    plan.appendChild(createText("span", "One month · 200 AI actions each UTC day"));
    panel.appendChild(plan);

    if (payment.status === "pending") {
      setStatus("Payment request ready. Transfer the exact amount, then submit the transfer reference for review.", false);
      panel.appendChild(paymentDetails(payment, instructions));
      const reference = document.createElement("div");
      reference.className = "ai-payment-reference";
      reference.appendChild(createText("small", "Your JOVAN payment reference"));
      reference.appendChild(createText("code", payment.reference));
      reference.appendChild(createText("small", "Keep this reference with your transfer receipt."));
      panel.appendChild(reference);

      const help = createText("p", "Before sending, verify the recipient name shown in OPay. JOVAN will not activate access from a self-reported transfer; an administrator must confirm the payment.", "ai-payment-help");
      panel.appendChild(help);
      const form = document.createElement("form");
      form.className = "ai-payment-form";
      const label = createText("label", "OPay transfer reference");
      label.htmlFor = "ai-transfer-reference";
      const input = document.createElement("input");
      input.id = "ai-transfer-reference";
      input.name = "transferReference";
      input.type = "text";
      input.autocomplete = "off";
      input.minLength = 3;
      input.maxLength = 120;
      input.required = true;
      input.placeholder = "Enter the transaction reference from your receipt";
      const submit = createText("button", "Submit for verification", "button button-primary");
      submit.type = "submit";
      form.appendChild(label);
      form.appendChild(input);
      form.appendChild(submit);
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        submit.disabled = true;
        try {
          const result = await callApi("payment_submit", {
            reference: payment.reference,
            transferReference: input.value,
          });
          renderPayment(result.payment, result.paymentInstructions);
        } catch (error) {
          setStatus(error.message, true);
          submit.disabled = false;
        }
      });
      panel.appendChild(form);
      return;
    }

    if (payment.status === "submitted") {
      setStatus("Transfer reference submitted. Your Studio Plus access will begin after a JOVAN administrator verifies the payment.", false);
      panel.appendChild(paymentDetails(payment, instructions));
      if (payment.transferReference) {
        panel.appendChild(createText("p", "Submitted transfer reference: " + payment.transferReference, "ai-payment-help"));
      }
      const refresh = createText("button", "Refresh payment status", "button button-outline ai-payment-refresh");
      refresh.type = "button";
      refresh.addEventListener("click", refreshStatus);
      panel.appendChild(refresh);
      return;
    }

    if (payment.status === "paid") {
      setStatus("Payment verified. Studio Plus is active until " + new Date(payment.expiresAt).toLocaleDateString() + ".", false);
      studioLink.classList.remove("hidden");
      return;
    }

    setStatus("This payment request was not approved. Start a new request after checking the transfer details.", true);
    const newRequest = createText("button", "Start a new payment request", "button button-primary ai-payment-new");
    newRequest.type = "button";
    newRequest.addEventListener("click", async function () {
      newRequest.disabled = true;
      try {
        await startPayment();
      } catch (error) {
        setStatus(error.message, true);
        newRequest.disabled = false;
      }
    });
    panel.appendChild(newRequest);
  }

  async function refreshStatus() {
    setStatus("Checking payment status…", false);
    try {
      const result = await callApi("payment_status", { reference: paymentReference });
      renderPayment(result.payment, result.paymentInstructions);
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  async function startPayment() {
    setStatus("Preparing your payment request…", false);
    const result = await callApi("payment_create");
    if (result.active) {
      panel.classList.add("hidden");
      setStatus("Studio Plus is already active until " + new Date(result.expiresAt).toLocaleDateString() + ".", false);
      studioLink.classList.remove("hidden");
      return;
    }
    if (!result.payment) throw new Error("JOVAN did not return a payment request. Try again.");
    setQueryReference(result.payment.reference);
    renderPayment(result.payment, result.paymentInstructions);
  }

  async function initialize() {
    if (!J) {
      setStatus("JOVAN account services are unavailable. Refresh the page or contact support.", true);
      return;
    }
    try {
      const client = await J.getSupabaseClient();
      if (!client) throw new Error("Online vendor sign-in is required. JOVAN account services are not configured.");
      const result = await client.auth.getSession();
      if (result.error) throw result.error;
      session = result.data.session;
      if (!session || !session.access_token || !session.user ||
          !session.user.app_metadata || session.user.app_metadata.role !== "vendor") {
        throw new Error("Sign in to your online vendor account to continue.");
      }
      const reference = new URLSearchParams(location.search).get("reference");
      if (reference) {
        paymentReference = reference;
        const payment = await callApi("payment_status", { reference: reference });
        renderPayment(payment.payment, payment.paymentInstructions);
      } else {
        await startPayment();
      }
    } catch (error) {
      setStatus(error.message || "The payment page could not verify your account.", true);
      if (!session) login.classList.remove("hidden");
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    initialize().catch(function (error) {
      setStatus(error.message || "The payment page could not be loaded.", true);
    });
  });
}());
