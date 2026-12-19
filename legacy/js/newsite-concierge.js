/* ==========================================================================
   JOVAN Concierge — self-contained, no backend dependency
   Restores the "Ask JOVAN" floating assistant on every page.
   ========================================================================== */
(function () {
  "use strict";

  var builtIn = [
    {
      keys: ["no monthly", "monthly fee", "subscription", "how much", "cost", "price", "pricing", "commission", "fee"],
      text: "There is no monthly vendor fee. JOVAN deducts a category-based commission (7–22%) from each successful, verified Paystack sale, starting with your first sale. Paystack processing fees are separate and buyers pay no JOVAN surcharge. AI Studio Plus is a separate ₦9,500/month plan."
    },
    {
      keys: ["free studio", "studio plus", "ai allowance", "generations", "tokens", "ai studio plan"],
      text: "Free Studio includes 3 AI actions per month. Studio Plus is ₦9,500 for one month and includes 200 AI actions per UTC day — questions, drafts, edits, and copy requests, not model tokens. Access starts after an administrator verifies your transfer; it does not auto-renew."
    },
    {
      keys: ["create a store", "make a store", "build a store", "storefront", "ai studio", "build a website", "generate"],
      text: "Sign in as a vendor, describe your business in AI Studio, choose a template, then refine the editable preview before publishing. Your storefront goes live after JOVAN confirms the online save, and you can keep editing it afterwards."
    },
    {
      keys: ["publish", "edit", "revise", "change design", "draft"],
      text: "Yes. Save and publish from AI Studio once the online save is confirmed. Browser-only drafts are not live. You can revise the design in AI Studio or update store details and listings in your workspace."
    },
    {
      keys: ["payment", "pay", "paystack", "checkout", "transfer", "screenshot", "verify"],
      text: "JOVAN orders use Paystack-hosted checkout (card, transfer, or USSD) and JOVAN verifies the payment. Screenshots are never verified. Payments arranged directly with a vendor outside JOVAN are not tracked as JOVAN orders. Keep your payment reference for any delivery question."
    },
    {
      keys: ["marketplace", "find a store", "browse", "discover", "directory"],
      text: "Open the Marketplace to browse published storefronts by shop, maker, or category. Store details come from each vendor. Share your own store link through the channels where your customers already find you."
    },
    {
      keys: ["account", "sign in", "log in", "register", "sign up", "customer", "vendor"],
      text: "Create a vendor account to build and publish a storefront, or a customer account to place orders. Signed-in vendors manage listings, orders, payouts, and performance in the workspace. Customer dashboard tools are still being rebuilt."
    },
    {
      keys: ["delivery", "shipping", "refund", "returns", "order status", "quote", "bespoke"],
      text: "Delivery terms are published by each vendor. For an order question, keep your payment reference and use the vendor's public contact link. Verified Paystack orders can be reviewed from your account; direct arrangements are handled with the vendor."
    },
    {
      keys: ["guarantee", "sales", "audience", "instagram", "whatsapp", "social"],
      text: "JOVAN gives your work a shareable home alongside your social channels, not a guaranteed audience or sales. Keep using Instagram and WhatsApp for discovery, and link your storefront so prices, policies, and product details stay together."
    }
  ];

  var supportCache = null;
  var matcherCache = null;

  function loadMatcher() {
    if (!matcherCache) {
      matcherCache = import(new URL("js/support-knowledge.mjs", location.href).href)
        .catch(function () { matcherCache = null; return null; });
    }
    return matcherCache;
  }

  function loadSupportAnswers() {
    if (supportCache) return supportCache;
    var base = location.href;
    supportCache = fetch(new URL("support.html", base).href, { credentials: "same-origin", headers: { Accept: "text/html" } })
      .then(function (r) {
        if (!r.ok) throw new Error("support unavailable");
        return r.text();
      })
      .then(function (html) {
        var page = new DOMParser().parseFromString(html, "text/html");
        return Array.prototype.map.call(page.querySelectorAll("[data-faq-item]"), function (item, i) {
          var summary = item.querySelector("summary");
          var section = item.closest("[data-faq-category]");
          return {
            id: item.id || "support-answer-" + (i + 1),
            question: summary ? summary.textContent.trim() : "",
            category: section && section.querySelector("h2") ? section.querySelector("h2").textContent.trim() : "",
            text: Array.prototype.map.call(item.querySelectorAll("p"), function (p) {
              return p.textContent.replace(/\s+/g, " ").trim();
            }).filter(Boolean).join(" ")
          };
        }).filter(function (a) { return a.question && a.text; });
      })
      .catch(function () { return []; });
    return supportCache;
  }

  function score(answer, question) {
    var words = question.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(function (w) { return w.length > 3; });
    var hay = (answer.question + " " + answer.category + " " + answer.text).toLowerCase();
    return words.reduce(function (n, w) { return n + (hay.indexOf(w) >= 0 ? 1 : 0); }, 0);
  }

  function findAnswer(question) {
    var lower = question.toLowerCase();
    var built = builtIn.find(function (item) {
      return item.keys.some(function (key) { return lower.indexOf(key) >= 0; });
    });

    return Promise.all([loadSupportAnswers(), loadMatcher()]).then(function (results) {
      var answers = results[0];
      var matcher = results[1];
      var best = null;

      if (matcher && typeof matcher.matchSupportAnswer === "function") {
        best = matcher.matchSupportAnswer(question, answers, null);
      } else {
        var bestScore = 0;
        answers.forEach(function (a) {
          var s = score(a, question);
          if (s > bestScore) { best = a; bestScore = s; }
        });
        if (bestScore < 2) best = null;
      }

      if (best) {
        return {
          text: best.text,
          source: { href: "support.html#" + encodeURIComponent(best.id), label: "Read support answer: " + best.question }
        };
      }
      if (built) return { text: built.text };
      return {
        text: "I can help with store setup, AI Studio, pricing, payments, the marketplace, and orders. Try asking about the monthly fee, how to publish a store, or how Paystack checkout works. You can also search the full Support guide."
      };
    });
  }

  function message(text, cls) {
    var el = document.createElement("div");
    el.className = "chat-message " + cls;
    el.textContent = text;
    return el;
  }

  var fab = document.querySelector(".ai-fab");
  var root = document.getElementById("ai-widget-root");
  if (!fab || !root) return;

  fab.addEventListener("click", function () {
    if (root.firstElementChild) { root.innerHTML = ""; return; }

    root.innerHTML =
      '<section class="ai-widget">' +
        '<div class="ai-widget-head"><strong>✳ JOVAN Concierge</strong><button type="button" aria-label="Close assistant">×</button></div>' +
        '<div class="ai-widget-log" aria-live="polite" aria-relevant="additions text">' +
          '<div class="chat-message assistant-message">Ask about JOVAN’s Support guide. I’ll search the published answers and link you to the matching help topic.</div>' +
        '</div>' +
        '<form class="ai-widget-form">' +
          '<input aria-label="Ask JOVAN Concierge" placeholder="Ask JOVAN anything…" autocomplete="off" maxlength="2000">' +
          '<button type="submit" aria-label="Send question">↑</button>' +
        '</form>' +
      '</section>';

    var widget = root.querySelector(".ai-widget");
    var log = widget.querySelector(".ai-widget-log");
    var form = widget.querySelector("form");
    var input = widget.querySelector("input");

    widget.querySelector(".ai-widget-head button").addEventListener("click", function () { root.innerHTML = ""; });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      input.value = "";
      log.appendChild(message(text, "user-message"));

      var typing = document.createElement("div");
      typing.className = "chat-message assistant-message";
      typing.innerHTML = '<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
      log.appendChild(typing);
      log.scrollTop = log.scrollHeight;

      findAnswer(text).then(function (answer) {
        typing.remove();
        var reply = message(answer.text, "assistant-message");
        log.appendChild(reply);
        if (answer.source) {
          var link = document.createElement("a");
          link.className = "chat-source-link";
          link.href = answer.source.href;
          link.textContent = answer.source.label;
          reply.appendChild(link);
        }
        log.scrollTop = log.scrollHeight;
      }).catch(function () {
        typing.remove();
        log.appendChild(message("Sorry, I couldn’t look that up just now. Please try again.", "assistant-message"));
        log.scrollTop = log.scrollHeight;
      });
    });

    input.focus();
  });
})();
