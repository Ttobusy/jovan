(function () {
  "use strict";

  const J = window.Jovan;
  const state = {
    apiClient: null,
    authUser: null,
    available: false,
    busy: false,
    selectedTemplate: "cake-studio",
    storeId: "",
    questions: [],
    design: null,
    committedDesign: null,
    versions: [],
    versionTimer: null
  };
  const fontNames = new Set(["Fraunces", "DM Sans", "Manrope", "Georgia"]);
  const templateNames = {
    "cake-studio": "Cake studio",
    "fashion-label": "Fashion label",
    "beauty-studio": "Beauty studio",
    "tech-shop": "Tech shop",
    "home-living": "Home & living",
    "creative-services": "Creative services",
    "food-bakery": "Food & bakery",
    jewellery: "Jewellery",
    wellness: "Wellness",
    "maker-market": "Maker market"
  };

  function byId(id) { return document.getElementById(id); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }
  function safeColor(value, fallback) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  }
  function safeFont(value, fallback) { return fontNames.has(value) ? value : fallback; }
  function historyStorageKey() {
    return state.authUser
      ? "jovan.aiStudio.history." + state.authUser.id + (state.storeId ? "." + state.storeId : "")
      : "";
  }
  function storedText(value, maxLength, fallback) {
    return typeof value === "string" && value.trim() ? value.trim().slice(0, maxLength) : fallback;
  }
  function normalizeStoredDesign(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const palette = value.palette && typeof value.palette === "object" ? value.palette : {};
    const fonts = value.fonts && typeof value.fonts === "object" ? value.fonts : {};
    const policies = value.policies && typeof value.policies === "object" ? value.policies : {};
    const sections = Array.isArray(value.sections) ? value.sections.slice(0, 4) : [];
    const options = Array.isArray(value.brandNameOptions) ? value.brandNameOptions.slice(0, 3) : [];
    const products = Array.isArray(value.productDescriptions) ? value.productDescriptions.slice(0, 3) : [];
    if (!storedText(value.brandName, 70, "") || sections.length < 2 || !options.length || !products.length) return null;
    const validKinds = ["story", "collection", "services", "gallery", "contact"];
    return {
      template: Object.prototype.hasOwnProperty.call(templateNames, value.template) ? value.template : "maker-market",
      brandName: storedText(value.brandName, 70, "My Store"),
      brandNameOptions: options.map(function (item) {
        return { name: storedText(item && item.name, 50, "My Store"), why: storedText(item && item.why, 120, "An alternate brand direction.") };
      }),
      tagline: storedText(value.tagline, 100, "Made with intention"),
      palette: {
        primary: safeColor(palette.primary, "#a64f30"),
        accent: safeColor(palette.accent, "#d7aa5b"),
        background: safeColor(palette.background, "#fffaf2"),
        ink: safeColor(palette.ink, "#302119")
      },
      fonts: { display: safeFont(fonts.display, "Fraunces"), body: safeFont(fonts.body, "DM Sans") },
      heroHeading: storedText(value.heroHeading, 100, "Made for your everyday"),
      heroSubheading: storedText(value.heroSubheading, 240, "A thoughtful collection from an independent maker."),
      aboutStory: storedText(value.aboutStory, 650, "A small business built with care."),
      logoDirection: storedText(value.logoDirection, 220, "A considered wordmark with a simple maker's mark."),
      productDescriptions: products.map(function (item) {
        return { name: storedText(item && item.name, 70, "Featured item"), description: storedText(item && item.description, 300, "Add verified details about this item.") };
      }),
      policies: {
        delivery: storedText(policies.delivery, 240, "Add your confirmed delivery options and timing."),
        returns: storedText(policies.returns, 240, "Add your confirmed returns and exchanges policy."),
        customOrders: storedText(policies.customOrders, 240, "Add your confirmed custom-order terms.")
      },
      sections: sections.map(function (item) {
        const kind = item && validKinds.includes(item.kind) ? item.kind : "story";
        return { title: storedText(item && item.title, 60, "Discover"), description: storedText(item && item.description, 280, "Add a short, accurate description."), kind: kind };
      })
    };
  }
  function persistDraft() {
    const key = historyStorageKey();
    if (!key || !window.sessionStorage) return;
    try {
      window.sessionStorage.setItem(key, JSON.stringify({
        design: state.design,
        versions: state.versions.slice(0, 12)
      }));
      const historyStatus = byId("studio-history-status");
      if (historyStatus) historyStatus.textContent = "Versions saved in this browser tab; not synced.";
    } catch (error) {
      const historyStatus = byId("studio-history-status");
      if (historyStatus) historyStatus.textContent = "Version history is only available while this page stays open.";
    }
  }
  function restoreDraft() {
    const key = historyStorageKey();
    if (!key || !window.sessionStorage) return null;
    try {
      const saved = window.sessionStorage.getItem(key);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object") return null;
      const design = normalizeStoredDesign(parsed.design);
      state.versions = Array.isArray(parsed.versions) ? parsed.versions.slice(0, 12).map(function (item) {
        const savedDesign = normalizeStoredDesign(item && item.design);
        return savedDesign ? { label: storedText(item.label, 60, "Saved version"), design: savedDesign } : null;
      }).filter(Boolean) : [];
      return design;
    } catch (error) {
      state.versions = [];
      setStatus("The saved local draft could not be read. You can continue with the last published storefront.", "error");
      return null;
    }
  }
  function setStatus(message, kind) {
    const status = byId("studio-status");
    if (!status) return;
    status.textContent = message;
    status.dataset.state = kind || "";
  }
  function setUsage(usage) {
    if (!usage) return;
    const tier = ["free", "pro", "featured"].includes(usage.tier) ? usage.tier : "free";
    const tierLabel = byId("studio-plan-tier");
    const counter = byId("studio-usage");
    const upgrade = byId("studio-upgrade-callout");
    const purchase = byId("studio-upgrade-link");
    if (tierLabel) tierLabel.textContent = tier === "featured"
      ? "STUDIO PLUS"
      : tier === "pro" ? "PRO STUDIO" : "FREE STUDIO";
    if (counter) {
      if (!Number.isSafeInteger(usage.limit) || usage.limit < 0) {
        counter.textContent = "AI allowance is unavailable. Please contact JOVAN for help.";
      } else {
        const resetDate = usage.resetsAt ? new Date(String(usage.resetsAt).slice(0, 10) + "T00:00:00Z") : null;
        const resetLabel = resetDate && !Number.isNaN(resetDate.getTime())
          ? " · resets " + new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(resetDate)
          : "";
        const periodLabel = usage.period === "day" ? "daily" : "monthly";
        counter.textContent = String(usage.used || 0) + " / " + usage.limit + " " + periodLabel + " AI actions" + resetLabel;
      }
    }
    if (upgrade) upgrade.classList.toggle("hidden",
      !Number.isSafeInteger(usage.limit) || usage.remaining !== 0 || tier === "featured");
    if (purchase) purchase.classList.toggle("hidden", tier === "featured");
  }
  function setControls() {
    const ask = byId("studio-ask-questions");
    const generate = byId("studio-generate");
    const publish = byId("studio-publish");
    if (ask) ask.disabled = !state.available || state.busy;
    if (generate) generate.disabled = !state.available || state.busy || !state.questions.length;
    document.querySelectorAll(".studio-ai-request").forEach(function (button) {
      button.disabled = !state.available || state.busy;
    });
    if (publish) publish.disabled = !state.available || state.busy || !state.design || !byId("studio-policy-reviewed").checked;
    document.querySelectorAll(".studio-template-grid button").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.template === state.selectedTemplate));
    });
  }
  function makeVersionLabel() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  function rememberDesign(label) {
    if (!state.design) return;
    const baseline = state.committedDesign || state.design;
    if (JSON.stringify(baseline) !== JSON.stringify(state.design)) {
      state.versions.unshift({ label: label || makeVersionLabel(), design: clone(baseline) });
      state.versions = state.versions.slice(0, 12);
      state.committedDesign = clone(state.design);
      renderHistory();
    }
  }
  function commitCurrentVersion() {
    if (!state.design || !state.committedDesign || JSON.stringify(state.committedDesign) === JSON.stringify(state.design)) return;
    clearTimeout(state.versionTimer);
    state.versions.unshift({ label: makeVersionLabel(), design: clone(state.committedDesign) });
    state.versions = state.versions.slice(0, 12);
    state.committedDesign = clone(state.design);
    renderHistory();
  }
  function scheduleVersionCommit() {
    clearTimeout(state.versionTimer);
    state.versionTimer = setTimeout(function () {
      commitCurrentVersion();
      persistDraft();
    }, 700);
  }
  function renderHistory() {
    const list = byId("studio-history-list");
    const count = byId("studio-history-count");
    const undo = byId("studio-undo");
    if (!list || !count || !undo) return;
    list.replaceChildren();
    count.textContent = state.versions.length + (state.versions.length === 1 ? " saved version" : " saved versions");
    undo.disabled = !state.versions.length || state.busy;
    state.versions.forEach(function (version, index) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Restore " + version.label;
      button.addEventListener("click", function () { restoreVersion(index); });
      item.appendChild(button);
      list.appendChild(item);
    });
    persistDraft();
  }
  function restoreVersion(index) {
    if (!state.versions[index]) return;
    state.versions.unshift({ label: "Before restore · " + makeVersionLabel(), design: clone(state.design) });
    const restored = state.versions.splice(index + 1, 1)[0];
    state.design = clone(restored.design);
    state.committedDesign = clone(state.design);
    state.versions = state.versions.slice(0, 12);
    fillEditors();
    renderPreview();
    renderHistory();
    setStatus("Previous version restored. Publish when you are ready.", "success");
  }
  function recordBeforeReplacement(label) {
    if (state.design) {
      state.versions.unshift({ label: label || makeVersionLabel(), design: clone(state.design) });
      state.versions = state.versions.slice(0, 12);
      renderHistory();
    }
  }
  function designForStorage() {
    const design = clone(state.design);
    design.title = design.brandName;
    design.description = design.heroSubheading;
    design.theme = design.palette.primary;
    return design;
  }
  function renderPreview() {
    const root = byId("studio-live-preview");
    const label = byId("studio-preview-label");
    if (!root) return;
    if (!state.design) {
      root.innerHTML = '<div class="studio-preview-empty"><span aria-hidden="true">✳</span><strong>Give your idea a place to live.</strong><p>Choose a template, answer a few questions, then preview your storefront here.</p></div>';
      if (label) label.textContent = "Your storefront will appear here";
      return;
    }
    const design = state.design;
    const palette = design.palette || {};
    const colors = {
      primary: safeColor(palette.primary, "#a64f30"),
      accent: safeColor(palette.accent, "#d7aa5b"),
      background: safeColor(palette.background, "#fffaf2"),
      ink: safeColor(palette.ink, "#302119")
    };
    const fonts = design.fonts || {};
    const display = safeFont(fonts.display, "Fraunces");
    const body = safeFont(fonts.body, "DM Sans");
    const sections = (Array.isArray(design.sections) ? design.sections : []).slice(0, 4);
    const cards = sections.map(function (section, index) {
      return '<article class="preview-site-card"><small>0' + (index + 1) + ' / ' + escapeHtml(String(section.kind || "story").toUpperCase()) + '</small><button type="button" class="preview-click-edit preview-section-title" data-section-index="' + index + '" data-section-field="title" aria-label="Edit section ' + (index + 1) + ' heading"><h3>' + escapeHtml(section.title) + '</h3></button><button type="button" class="preview-click-edit preview-section-description" data-section-index="' + index + '" data-section-field="description" aria-label="Edit section ' + (index + 1) + ' description"><p>' + escapeHtml(section.description) + '</p></button></article>';
    }).join("");
    const template = Object.prototype.hasOwnProperty.call(templateNames, design.template) ? design.template : "maker-market";
    root.innerHTML = '<div class="preview-site" data-template="' + template + '" style="--preview-primary:' + colors.primary + ';--preview-accent:' + colors.accent + ';--preview-background:' + colors.background + ';--preview-ink:' + colors.ink + ';--preview-display:' + JSON.stringify(display) + ',Georgia,serif;--preview-body:' + JSON.stringify(body) + ',Arial,sans-serif">' +
      '<header class="preview-site-header"><button type="button" class="preview-click-edit preview-site-brand" data-edit-field="brandName" aria-label="Edit brand name">' + escapeHtml(design.brandName) + '</button><nav class="preview-site-nav" aria-label="Storefront preview navigation"><span>Our story</span><span>Collection</span><span>Contact</span></nav></header>' +
      '<section class="preview-site-hero"><div class="preview-site-hero-copy"><span class="preview-site-kicker">' + escapeHtml(design.tagline) + '</span><button type="button" class="preview-click-edit" data-edit-field="heroHeading" aria-label="Edit hero headline"><h1>' + escapeHtml(design.heroHeading) + '</h1></button><button type="button" class="preview-click-edit" data-edit-field="heroSubheading" aria-label="Edit hero description"><p>' + escapeHtml(design.heroSubheading) + '</p></button><span class="preview-site-action">Explore the collection ↗</span></div><div class="preview-site-art" aria-hidden="true"><span>' + escapeHtml(templateNames[template]) + '</span></div></section>' +
      '<section class="preview-site-about"><span class="preview-site-kicker">A NOTE FROM THE MAKER</span><button type="button" class="preview-click-edit" data-edit-field="aboutStory" aria-label="Edit the About story"><h2>' + escapeHtml(design.brandName) + '</h2><p>' + escapeHtml(design.aboutStory) + '</p></button></section>' +
      '<section class="preview-site-section"><span>MADE WITH INTENTION</span><h2>Explore the studio</h2><div class="preview-site-cards">' + cards + '</div></section>' +
      '<footer class="preview-site-footer"><span>' + escapeHtml(design.brandName) + ' · ' + escapeHtml(design.tagline) + '</span><span>Storefront preview · JOVAN</span></footer></div>';
    if (label) label.textContent = templateNames[template] + " · click text to edit";
    root.querySelectorAll("[data-edit-field]").forEach(function (button) {
      button.addEventListener("click", function () {
        const field = document.querySelector('[data-design-field="' + button.dataset.editField + '"]');
        if (field) {
          field.focus();
          field.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    });
    root.querySelectorAll("[data-section-index][data-section-field]").forEach(function (button) {
      button.addEventListener("click", function () {
        const field = byId("studio-section-" + button.dataset.sectionIndex + "-" + button.dataset.sectionField);
        if (field) {
          field.focus();
          field.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    });
  }
  function fillEditors() {
    if (!state.design) return;
    const design = state.design;
    byId("studio-editors").classList.remove("hidden");
    byId("studio-brand-name").value = design.brandName || "";
    byId("studio-tagline").value = design.tagline || "";
    byId("studio-hero-heading").value = design.heroHeading || "";
    byId("studio-hero-subheading").value = design.heroSubheading || "";
    byId("studio-about").value = design.aboutStory || "";
    ["primary", "accent", "background", "ink"].forEach(function (key) {
      byId("studio-color-" + key).value = safeColor(design.palette && design.palette[key], "#a64f30");
    });
    byId("studio-font-display").value = safeFont(design.fonts && design.fonts.display, "Fraunces");
    byId("studio-font-body").value = safeFont(design.fonts && design.fonts.body, "DM Sans");
    byId("studio-logo-direction").textContent = design.logoDirection || "";
    byId("studio-policy-delivery").value = design.policies.delivery;
    byId("studio-policy-returns").value = design.policies.returns;
    byId("studio-policy-custom").value = design.policies.customOrders;
    renderProductDrafts();
    renderSectionDrafts();
    renderBrandOptions();
    setControls();
  }
  function renderProductDrafts() {
    const root = byId("studio-product-drafts-list");
    if (!root || !state.design) return;
    root.replaceChildren();
    (state.design.productDescriptions || []).slice(0, 3).forEach(function (product, index) {
      const card = document.createElement("article");
      card.className = "studio-product-draft";
      const nameLabel = document.createElement("label");
      nameLabel.textContent = "Example product name";
      const name = document.createElement("input");
      name.maxLength = 70;
      name.value = product.name;
      nameLabel.appendChild(name);
      const descriptionLabel = document.createElement("label");
      descriptionLabel.textContent = "Example description";
      const description = document.createElement("textarea");
      description.rows = 3;
      description.maxLength = 300;
      description.value = product.description;
      descriptionLabel.appendChild(description);
      let copyButton;
      name.addEventListener("input", function () {
        state.design.productDescriptions[index].name = name.value;
        if (copyButton) copyButton.dataset.copyText = name.value + "\n" + description.value;
        scheduleVersionCommit();
      });
      description.addEventListener("input", function () {
        state.design.productDescriptions[index].description = description.value;
        if (copyButton) copyButton.dataset.copyText = name.value + "\n" + description.value;
        scheduleVersionCommit();
      });
      name.addEventListener("change", commitCurrentVersion);
      description.addEventListener("change", commitCurrentVersion);
      card.appendChild(nameLabel);
      card.appendChild(descriptionLabel);
      copyButton = addCopyButton(card, product.name + "\n" + product.description, "Copy example copy");
      root.appendChild(card);
    });
  }
  function renderSectionDrafts() {
    const root = byId("studio-section-drafts-list");
    if (!root || !state.design) return;
    root.replaceChildren();
    (state.design.sections || []).slice(0, 4).forEach(function (section, index) {
      const card = document.createElement("article");
      card.className = "studio-section-draft";
      const titleLabel = document.createElement("label");
      titleLabel.textContent = "Section " + (index + 1) + " heading";
      const title = document.createElement("input");
      title.id = "studio-section-" + index + "-title";
      title.maxLength = 60;
      title.value = section.title;
      titleLabel.appendChild(title);
      const descriptionLabel = document.createElement("label");
      descriptionLabel.textContent = "Section description";
      const description = document.createElement("textarea");
      description.id = "studio-section-" + index + "-description";
      description.rows = 2;
      description.maxLength = 280;
      description.value = section.description;
      descriptionLabel.appendChild(description);
      title.addEventListener("input", function () {
        state.design.sections[index].title = title.value;
        renderPreview();
        scheduleVersionCommit();
      });
      description.addEventListener("input", function () {
        state.design.sections[index].description = description.value;
        renderPreview();
        scheduleVersionCommit();
      });
      title.addEventListener("change", commitCurrentVersion);
      description.addEventListener("change", commitCurrentVersion);
      card.appendChild(titleLabel);
      card.appendChild(descriptionLabel);
      root.appendChild(card);
    });
  }
  function renderBrandOptions() {
    const root = byId("studio-brand-options");
    if (!root || !state.design) return;
    root.replaceChildren();
    (state.design.brandNameOptions || []).slice(0, 3).forEach(function (option) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = option.name;
      const reason = document.createElement("small");
      reason.textContent = option.why;
      button.appendChild(reason);
      button.addEventListener("click", function () {
        rememberDesign("Before name change · " + makeVersionLabel());
        state.design.brandName = option.name;
        byId("studio-brand-name").value = option.name;
        renderPreview();
        setControls();
      });
      root.appendChild(button);
    });
  }
  function updateDesignField(field, value) {
    if (!state.design) return;
    if (field in state.design) state.design[field] = value;
    renderPreview();
    scheduleVersionCommit();
    setControls();
  }
  function updateColorField(field, value) {
    if (!state.design || !["primary", "accent", "background", "ink"].includes(field)) return;
    state.design.palette[field] = safeColor(value, "#a64f30");
    renderPreview();
    scheduleVersionCommit();
    setControls();
  }
  function updateFontField(field, value) {
    if (!state.design || !["display", "body"].includes(field)) return;
    state.design.fonts[field] = safeFont(value, "DM Sans");
    renderPreview();
    scheduleVersionCommit();
    setControls();
  }
  function updatePolicyField(field, value) {
    if (!state.design || !["delivery", "returns", "customOrders"].includes(field)) return;
    state.design.policies[field] = value;
    byId("studio-policy-reviewed").checked = false;
    scheduleVersionCommit();
    setControls();
  }
  function displayQuestions(questions) {
    state.questions = questions;
    const root = byId("studio-question-fields");
    const card = byId("studio-question-card");
    root.replaceChildren();
    questions.forEach(function (item, index) {
      const label = document.createElement("label");
      label.textContent = item.question;
      const hint = document.createElement("small");
      hint.textContent = item.hint;
      const answer = document.createElement("textarea");
      answer.rows = 2;
      answer.maxLength = 300;
      answer.dataset.questionIndex = String(index);
      answer.setAttribute("aria-label", item.question);
      answer.placeholder = "Your answer (optional)";
      label.appendChild(hint);
      label.appendChild(answer);
      root.appendChild(label);
    });
    card.classList.remove("hidden");
    setControls();
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  async function getAuthToken() {
    if (!state.available || !state.apiClient) throw new Error("Sign in to a vendor account to use AI Studio.");
    const result = await state.apiClient.auth.getSession();
    if (result.error) throw result.error;
    const session = result.data.session;
    if (!session || !session.access_token || session.user.id !== state.authUser.id) {
      throw new Error("Your vendor session has expired. Sign in again.");
    }
    return session.access_token;
  }
  async function request(action, values) {
    const token = await getAuthToken();
    let response;
    try {
      response = await fetch("/api/ai-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify(Object.assign({ action: action }, values))
      });
    } catch (_) {
      throw new Error("AI Studio could not reach JOVAN. Check your connection and try again.");
    }
    let result;
    try { result = await response.json(); } catch (_) { throw new Error("AI Studio received an unreadable response. Try again."); }
    if (!response.ok) {
      const error = new Error(result.error || "AI Studio could not complete that request.");
      error.status = response.status;
      error.payload = result;
      throw error;
    }
    if (result.usage) setUsage(result.usage);
    return result;
  }
  async function withAIRequest(button, action) {
    if (state.busy) return;
    state.busy = true;
    const original = button.innerHTML;
    button.textContent = "Working…";
    setControls();
    document.querySelector(".studio-controls").setAttribute("aria-busy", "true");
    try {
      return await action();
    } catch (error) {
      if (error.payload && error.payload.quota) setUsage(error.payload.quota);
      if (error.status === 402 && (!error.payload || !error.payload.quota || error.payload.quota.tier !== "featured")) {
        byId("studio-upgrade-callout").classList.remove("hidden");
      }
      setStatus(error.message || "AI Studio could not complete that request.", "error");
      return null;
    } finally {
      button.innerHTML = original;
      state.busy = false;
      document.querySelector(".studio-controls").removeAttribute("aria-busy");
      setControls();
      renderHistory();
    }
  }
  function getCurrentStore() {
    if (!state.authUser || !J || typeof J.getStores !== "function") return null;
    const current = J.currentUser();
    const possibleOwners = [state.authUser.id, current && current.authId, current && current.id].filter(Boolean);
    const stores = J.getStores().filter(function (store) { return possibleOwners.includes(store.ownerId); });
    if (state.storeId) return stores.find(function (store) { return store.id === state.storeId; }) || null;
    return stores[0] || null;
  }
  function vendorStoreContext() {
    const store = getCurrentStore();
    if (!store) return null;
    return {
      name: String(store.name || "").slice(0, 70),
      category: String(store.category || "").slice(0, 60),
      description: String(store.description || "").slice(0, 350)
    };
  }
  function readBrief() {
    const brief = byId("studio-brief").value.trim();
    if (!brief) throw new Error("Describe your business first so the AI can ask useful questions.");
    if (brief.length > 2400) throw new Error("Keep your business brief under 2,400 characters.");
    return brief;
  }
  async function askQuestions() {
    const button = byId("studio-ask-questions");
    const brief = readBrief();
    await withAIRequest(button, async function () {
      setStatus("Thinking through what your storefront needs…");
      const result = await request("questions", { prompt: brief, template: state.selectedTemplate });
      if (!Array.isArray(result.questions) || result.questions.length < 2) throw new Error("AI Studio did not return the expected follow-up questions.");
      displayQuestions(result.questions);
      setStatus("A few quick answers will help shape your first draft.", "success");
    });
  }
  async function generateDesign() {
    const button = byId("studio-generate");
    await withAIRequest(button, async function () {
      const answers = Array.from(byId("studio-question-fields").querySelectorAll("textarea")).map(function (field, index) {
        return { question: state.questions[index].question, answer: field.value.trim().slice(0, 300) };
      });
      setStatus("Building your storefront draft…");
      const result = await request("generate", {
        prompt: readBrief(),
        template: state.selectedTemplate,
        answers: answers,
        design: { template: state.selectedTemplate },
        store: vendorStoreContext()
      });
      if (!result.design || !Array.isArray(result.design.sections)) throw new Error("AI Studio did not return a complete storefront draft.");
      recordBeforeReplacement("Before draft · " + makeVersionLabel());
      state.design = result.design;
      state.committedDesign = clone(state.design);
      byId("studio-policy-reviewed").checked = false;
      fillEditors();
      renderPreview();
      renderHistory();
      setStatus("Your first draft is ready. Edit the text and colors, then review the policy drafts.", "success");
    });
  }
  async function editDesign(event) {
    event.preventDefault();
    const instruction = byId("studio-edit-instruction").value.trim();
    if (!instruction) { setStatus("Describe the change you want to make.", "error"); return; }
    if (!state.design) { setStatus("Build a storefront draft before asking for a revision.", "error"); return; }
    await withAIRequest(event.currentTarget.querySelector("button"), async function () {
      commitCurrentVersion();
      setStatus("Refining your storefront…");
      const result = await request("edit", {
        instruction: instruction,
        template: state.selectedTemplate,
        design: state.design
      });
      if (!result.design) throw new Error("AI Studio did not return an updated storefront.");
      recordBeforeReplacement("Before AI edit · " + makeVersionLabel());
      state.design = result.design;
      state.committedDesign = clone(state.design);
      byId("studio-policy-reviewed").checked = false;
      fillEditors();
      renderPreview();
      renderHistory();
      byId("studio-edit-instruction").value = "";
      setStatus("Your storefront has been revised. Review the policy drafts again before publishing.", "success");
    });
  }
  function appendResultParagraph(root, title, text) {
    const paragraph = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = title + ": ";
    paragraph.appendChild(strong);
    paragraph.appendChild(document.createTextNode(text));
    root.appendChild(paragraph);
  }
  function addCopyButton(root, value, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.dataset.copyText = value;
    button.addEventListener("click", async function () {
      try {
        const copyText = button.dataset.copyText || value;
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(copyText);
        else {
          const temporary = document.createElement("textarea");
          temporary.value = copyText;
          temporary.style.position = "fixed";
          temporary.style.opacity = "0";
          document.body.appendChild(temporary);
          temporary.select();
          const copied = document.execCommand("copy");
          temporary.remove();
          if (!copied) throw new Error("Copy is not available in this browser.");
        }
        button.textContent = "Copied";
      } catch (error) {
        setStatus(error.message || "Could not copy this text.", "error");
      }
    });
    root.appendChild(button);
    return button;
  }
  async function writeProductCopy(event) {
    event.preventDefault();
    const details = byId("studio-product-details").value.trim();
    if (!details) { setStatus("Add verified product details first.", "error"); return; }
    await withAIRequest(event.currentTarget.querySelector("button"), async function () {
      setStatus("Writing product copy from the details you supplied…");
      const result = await request("product_description", { itemDetails: details, template: state.selectedTemplate });
      const root = byId("studio-product-result");
      root.replaceChildren();
      appendResultParagraph(root, "Name", result.name);
      appendResultParagraph(root, "Short description", result.shortDescription);
      appendResultParagraph(root, "Description", result.longDescription);
      const highlights = document.createElement("p");
      highlights.textContent = "Highlights: " + result.highlights.join(" · ");
      root.appendChild(highlights);
      addCopyButton(root, result.name + "\n\n" + result.shortDescription + "\n\n" + result.longDescription + "\n\n" + result.highlights.map(function (item) { return "• " + item; }).join("\n"), "Copy product copy");
      root.classList.remove("hidden");
      setStatus("Product copy is ready to review and copy. It was not added to your live catalog.", "success");
    });
  }
  async function writeSocialCaptions(event) {
    event.preventDefault();
    const details = byId("studio-caption-details").value.trim();
    if (!details) { setStatus("Describe what you are sharing first.", "error"); return; }
    await withAIRequest(event.currentTarget.querySelector("button"), async function () {
      setStatus("Drafting captions from your notes…");
      const result = await request("social_caption", { captionDetails: details, template: state.selectedTemplate });
      const root = byId("studio-caption-result");
      root.replaceChildren();
      appendResultParagraph(root, "Instagram", result.instagram);
      addCopyButton(root, result.instagram, "Copy Instagram caption");
      appendResultParagraph(root, "WhatsApp", result.whatsapp);
      addCopyButton(root, result.whatsapp, "Copy WhatsApp caption");
      root.classList.remove("hidden");
      setStatus("Your captions are ready to review and copy.", "success");
    });
  }
  function policySummary() {
    const policies = state.design.policies;
    return [
      policies.delivery ? "Delivery: " + policies.delivery : "",
      policies.returns ? "Returns & exchanges: " + policies.returns : "",
      policies.customOrders ? "Custom orders: " + policies.customOrders : ""
    ].filter(Boolean).join("\n");
  }
  async function publishStore() {
    if (!state.design || !byId("studio-policy-reviewed").checked) return;
    const button = byId("studio-publish");
    button.disabled = true;
    button.textContent = "Saving to your store…";
    setStatus("Saving your storefront to your vendor account…");
    try {
      if (!J || typeof J.updateOwnedStore !== "function") throw new Error("The vendor store editor is unavailable. Reload the page and try again.");
      const design = designForStorage();
      const saved = await J.updateOwnedStore({
        name: design.brandName,
        description: design.heroSubheading,
        theme: design.palette.primary,
        policies: policySummary(),
        siteDesign: design,
        siteTitle: design.brandName,
        siteTagline: design.tagline,
        siteDescription: design.heroSubheading
      }, "Your AI Studio storefront was published to your vendor store.", "store", state.storeId);
      if (!saved) {
        setStatus("Your changes remain saved in this browser, but cloud sync did not confirm the publish. Check your Supabase connection and retry.", "error");
        return;
      }
      const savedStore = getCurrentStore();
      if (savedStore) state.storeId = savedStore.id;
      setStatus("Published to your JOVAN vendor store. Reopen AI Studio to edit the storefront design.", "success");
      const historyStatus = byId("studio-history-status");
      if (historyStatus) historyStatus.textContent = "Published to your vendor account";
    } catch (error) {
      setStatus(error.message || "Your storefront could not be published.", "error");
    } finally {
      button.innerHTML = 'Publish storefront <span aria-hidden="true">↗</span>';
      setControls();
    }
  }
  async function undo() {
    if (!state.versions.length || state.busy) return;
    const previous = state.versions.shift();
    state.design = clone(previous.design);
    state.committedDesign = clone(state.design);
    byId("studio-policy-reviewed").checked = false;
    fillEditors();
    renderPreview();
    renderHistory();
    setStatus("Undo complete. Review policy drafts before publishing.", "success");
  }
  function updateBriefCount() {
    const value = byId("studio-brief").value.length;
    byId("studio-brief-count").textContent = value.toLocaleString() + " / 2,400";
    if (state.questions.length) {
      state.questions = [];
      byId("studio-question-card").classList.add("hidden");
      setStatus("Your brief changed. Ask the questions again before generating this draft.");
      setControls();
    }
  }
  function bindControls() {
    byId("studio-brief").addEventListener("input", updateBriefCount);
    document.querySelectorAll(".studio-template-grid button").forEach(function (button) {
      button.addEventListener("click", function () {
        if (state.questions.length && !state.design) {
          state.questions = [];
          byId("studio-question-card").classList.add("hidden");
          setStatus("The template changed. Ask the questions again so they fit this direction.");
        }
        if (state.design && state.design.template !== button.dataset.template) {
          commitCurrentVersion();
          state.versions.unshift({ label: "Before template change · " + makeVersionLabel(), design: clone(state.design) });
          state.versions = state.versions.slice(0, 12);
          state.design.template = button.dataset.template;
          state.committedDesign = clone(state.design);
          renderPreview();
          renderHistory();
        }
        state.selectedTemplate = button.dataset.template;
        setControls();
      });
    });
    byId("studio-ask-questions").addEventListener("click", function () {
      askQuestions().catch(function (error) { setStatus(error.message || "AI Studio could not complete that request.", "error"); });
    });
    byId("studio-generate").addEventListener("click", generateDesign);
    byId("studio-edit-form").addEventListener("submit", editDesign);
    byId("studio-product-form").addEventListener("submit", writeProductCopy);
    byId("studio-caption-form").addEventListener("submit", writeSocialCaptions);
    byId("studio-publish").addEventListener("click", publishStore);
    byId("studio-undo").addEventListener("click", undo);
    byId("studio-policy-reviewed").addEventListener("change", setControls);
    document.querySelectorAll("[data-design-field]").forEach(function (field) {
      field.addEventListener("input", function () { updateDesignField(field.dataset.designField, field.value); });
      field.addEventListener("change", commitCurrentVersion);
    });
    document.querySelectorAll("[data-color-field]").forEach(function (field) {
      field.addEventListener("input", function () { updateColorField(field.dataset.colorField, field.value); });
      field.addEventListener("change", commitCurrentVersion);
    });
    document.querySelectorAll("[data-font-field]").forEach(function (field) {
      field.addEventListener("change", function () {
        updateFontField(field.dataset.fontField, field.value);
        commitCurrentVersion();
      });
    });
    document.querySelectorAll("[data-policy-field]").forEach(function (field) {
      field.addEventListener("input", function () { updatePolicyField(field.dataset.policyField, field.value); });
      field.addEventListener("change", commitCurrentVersion);
    });
    document.querySelectorAll("[data-device]").forEach(function (button) {
      button.addEventListener("click", function () {
        byId("studio-preview-viewport").dataset.device = button.dataset.device;
        document.querySelectorAll("[data-device]").forEach(function (item) {
          item.setAttribute("aria-pressed", String(item === button));
        });
      });
    });
  }
  async function initialize() {
    await J.whenReady();
    bindControls();
    renderHistory();
    const localUser = J.currentUser();
    if (!localUser || localUser.role !== "vendor") {
      setStatus("Sign in with a vendor account to use the AI builder. Your storefront draft is only available to vendor accounts.");
      byId("studio-login-link").classList.remove("hidden");
      byId("studio-auth-state").textContent = "Vendor sign-in required";
      setControls();
      return;
    }
    try {
      state.apiClient = await J.getSupabaseClient();
      if (!state.apiClient) throw new Error("Online sign-in is required. Supabase is not configured in this browser.");
      const sessionResult = await state.apiClient.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      const session = sessionResult.data.session;
      if (!session || !session.user) {
        byId("studio-login-link").classList.remove("hidden");
        throw new Error("Sign in to your online vendor account to continue.");
      }
      if (!session.user.app_metadata || session.user.app_metadata.role !== "vendor") {
        throw new Error("AI Studio generation is available to vendor accounts only.");
      }
      state.authUser = session.user;
      state.storeId = new URLSearchParams(location.search).get("store") || "";
      state.available = true;
      byId("studio-auth-state").textContent = "Signed in as a vendor";
      byId("studio-login-link").classList.add("hidden");
      const usage = await request("usage", {});
      setUsage(usage.usage);
      const localDraft = restoreDraft();
      const store = getCurrentStore();
      if (state.storeId && !store) {
        throw new Error("That storefront could not be found in your vendor account. Open AI Studio from its Dashboard store card and try again.");
      }
      if (store) state.storeId = store.id;
      const savedDesign = localDraft || (store && store.siteDesign && typeof store.siteDesign === "object" ? store.siteDesign : null);
      if (savedDesign) {
        const design = normalizeStoredDesign(savedDesign) || savedDesign;
        if (design.palette && design.fonts && design.policies && Array.isArray(design.sections) &&
            design.brandName && design.heroHeading) {
          state.design = clone(design);
          state.design.template = Object.prototype.hasOwnProperty.call(templateNames, design.template) ? design.template : "maker-market";
          state.committedDesign = clone(state.design);
          state.selectedTemplate = state.design.template;
          byId("studio-policy-reviewed").checked = false;
          fillEditors();
          renderPreview();
          renderHistory();
          setStatus("Your saved storefront is loaded. Edit the design, then review policy drafts before publishing.", "success");
        }
      }
    } catch (error) {
      state.available = false;
      byId("studio-auth-state").textContent = "Vendor account required";
      setStatus(error.message || "AI Studio could not verify your account.", "error");
      if (!J.currentUser() || !J.currentUser().authId) byId("studio-login-link").classList.remove("hidden");
    }
    setControls();
  }

  if (J && byId("studio-brief")) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
    else initialize();
  }
})();
