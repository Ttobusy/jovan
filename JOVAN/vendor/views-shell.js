/* =========================================================
   JOVAN — login, application shell, sidebar and top bar
   ========================================================= */

function loginView() {
  const latestRequest = pendingTransactions()[0] || sortedTransactions()[0];
  const checkedIn = checkedInTeam();
  const artAvatars = checkedIn.slice(0, 3).map((member) => avatarMarkup(member.name, "sm")).join("");
  const artExtra = Math.max(0, checkedIn.length - 3);

  return `
    <main class="login-shell">
      <div class="login-art-wrap">
        <section class="login-art" aria-label="Meet JOVAN">
          <span class="art-orbit" aria-hidden="true"><span class="art-orbit-dot"></span></span>
          ${brandMarkup("on-dark")}

          <div class="art-content">
            <p class="art-eyebrow">One calm place to run vendor commerce</p>
            <h1 class="art-heading">Every vendor,<br>every storefront, <em>in&nbsp;step.</em></h1>
            <p class="art-copy">JOVAN brings Paystack payments, customer listings, product margins, promotions and seller payouts into one clear Naira view — so independent vendors can launch, sell and get paid on time.</p>
          </div>

          <div class="art-footer">
            <div class="art-cards">
              <div class="glass-card" aria-hidden="true">
                <div class="glass-top">
                  <span class="glass-icon">${icon("wallet")}</span>
                  Needs your approval
                </div>
                <div class="glass-main">
                  <div>
                    <strong>${esc(latestRequest ? latestRequest.merchant : "Moonrise Studio")}</strong>
                    <small>${esc(latestRequest ? latestRequest.requester : "Priya Shah")} · ${esc(latestRequest ? latestRequest.category : "Marketing")}</small>
                  </div>
                  <span class="glass-badge">${esc(formatCurrency(latestRequest ? latestRequest.amount : 1240, 0))}</span>
                </div>
              </div>
              <div class="glass-card art-team-card" aria-hidden="true">
                <div class="glass-top">
                  <span class="glass-icon">${icon("userCheck")}</span>
                  Team today
                </div>
                <div class="avatar-stack">
                  ${artAvatars}
                  ${artExtra > 0 ? `<span class="avatar sm avatar-more">+${artExtra}</span>` : ""}
                </div>
                <p>${checkedIn.length} teammates checked in</p>
              </div>
            </div>
            <p class="art-note"><strong>Built for vendor success.</strong>Commerce moves faster when everyone can see the plan.</p>
          </div>
        </section>
      </div>

      <section class="login-main">
        <div class="login-panel">
          <div class="mobile-brand">${brandMarkup("on-light")}</div>
          <p class="login-kicker">Welcome back</p>
          <h1>Sign in to your workspace.</h1>
          <p class="login-subtitle">A vendor-only workspace for storefronts, Paystack payments, customers and payouts. Customers shop on the public JOVAN website and cannot access this dashboard.</p>
          <p class="login-safety">${icon("shield")} Monitoring only — JOVAN never holds or moves your money. A Paystack account is required to accept payments; funds settle in your Paystack balance.</p>
          <p class="login-description">${icon("info")} This dashboard helps vendors track sales, monitor product profitability, manage payouts, view customers, and run margin checks — all in Naira. Your money stays in Paystack; JOVAN only tracks and reconciles transactions.</p>

          <form class="login-form" id="login-form" novalidate>
            <div class="field">
              <label for="login-email">Business email</label>
              <div class="input-shell">
                ${icon("mail")}
                <input id="login-email" name="email" type="email" autocomplete="email" placeholder="you@yourbusiness.com" required />
              </div>
            </div>

            <div class="field">
              <label for="login-password">Password</label>
              <div class="input-shell">
                ${icon("lock")}
                <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" minlength="4" required />
                <button class="icon-btn" type="button" data-action="toggle-password" aria-label="Show password">${icon("eye")}</button>
              </div>
            </div>

            <div class="form-options">
              <label class="checkbox-label">
                <input type="checkbox" id="login-remember" name="remember" checked />
                Keep me signed in
              </label>
              <span class="field-hint">Secure workspace</span>
            </div>

            <div class="form-error" id="login-error" role="alert">
              ${icon("alert")}
              <span>Enter a valid email and password to continue.</span>
            </div>

            <button class="submit-button" type="submit" id="login-submit">
              <span class="btn-spinner" aria-hidden="true"></span>
              <span class="btn-label">Sign in</span>
              ${icon("arrowRight", "btn-arrow")}
            </button>
          </form>

          <div class="login-divider">or</div>
          <button class="demo-button" type="button" data-action="demo-login">
            ${icon("sparkles")}
            Explore the JOVAN demo workspace
          </button>

          <p class="login-security">${icon("shield")} Protected by 256-bit encryption · SOC 2 Type II workspace</p>
          <p class="login-footer">© 2026 JOVAN Commerce, Inc. &nbsp;·&nbsp; A calmer way to run vendor commerce.</p>
        </div>
      </section>
    </main>
  `;
}

function appShell(route) {
  return `
    <div class="app-shell">
      ${sidebarView(route)}
      <div class="sidebar-scrim" data-action="close-sidebar" aria-hidden="true"></div>

      <div class="main-shell">
        ${topbarView(route)}
        <main class="content" id="main-content">
          ${pageForRoute(route)}
        </main>
      </div>

      <div id="notification-root"></div>
    </div>
  `;
}

function sidebarView(route) {
  const checkedIn = checkedInTeam();
  const pendingCount = pendingTransactions().length;
  const spent = monthlySpent();
  const remaining = Math.max(0, appState.money.monthlyBudget - spent);
  const usedPercent = appState.money.monthlyBudget > 0 ? Math.min(100, Math.round((spent / appState.money.monthlyBudget) * 100)) : 0;
  const nav = NAV_ITEMS.map((item) => {
    const isActive = item.id === route;
    const count = navCountFor(item.id);
    return `
      <button class="nav-item${isActive ? " active" : ""}" data-route="${item.id}" aria-current="${isActive ? "page" : "false"}">
        ${icon(item.icon)}
        <span>${item.label}</span>
        ${count > 0 ? `<span class="nav-count">${count}</span>` : ""}
      </button>
    `;
  }).join("");

  return `
    <aside class="sidebar" aria-label="Workspace navigation">
      <div class="sidebar-brand">${brandMarkup("on-light")}</div>

      <button class="workspace-switch" type="button" data-action="open-workspace" aria-label="View ${esc(currentCompany())} workspace">
        <span class="workspace-avatar" aria-hidden="true">${esc(businessInitials(currentCompany()))}</span>
        <span class="workspace-copy">
          <strong>${esc(currentCompany())}</strong>
          <span>Vendor-only commerce workspace</span>
        </span>
        ${icon("chevronDown")}
      </button>

      <div class="side-label">Workspace</div>
      <nav class="nav-list" aria-label="Main sections">${nav}</nav>

      <div class="sidebar-spacer"></div>

      <div class="budget-mini">
        <div class="budget-mini-head">
          <span>Monthly budget</span>
          ${icon("wallet")}
        </div>
        <div class="budget-mini-value">${esc(formatCurrency(remaining, 0))}<span>left</span></div>
        <div class="progress-track" aria-hidden="true">
          <div class="progress-fill" style="width:${usedPercent}%"></div>
        </div>
        <div class="budget-mini-foot">
          <span>${usedPercent}% used · ${checkedIn.length} team in</span>
          <button type="button" data-route="spending">Manage</button>
        </div>
      </div>

      <div class="sidebar-lower">
        <button class="sidebar-util" type="button" data-action="open-help">
          ${icon("help")}
          Help &amp; support
        </button>
      </div>

      <button class="sidebar-profile" type="button" data-action="open-account" aria-label="Open account menu">
        ${avatarMarkup(currentUserName(), "md")}
        <span class="profile-copy">
          <span class="profile-name">${esc(currentUserName())}</span>
          <span class="profile-role">${esc((appState.session && appState.session.role) || "Marketplace lead")}</span>
        </span>
        ${icon("more")}
      </button>
    </aside>
  `;
}

function topbarView(route) {
  const navItem = NAV_ITEMS.find((item) => item.id === route) || NAV_ITEMS[0];
  return `
    <header class="topbar">
      <div class="topbar-left">
        <button class="icon-btn menu-trigger" type="button" data-action="toggle-sidebar" aria-label="Open navigation">
          ${icon("menu")}
        </button>
        <div class="crumbs">
          <span class="cr-set"><span>${esc(currentCompany())}</span>${icon("chevronRight")}</span>
          <strong>${navItem.label}</strong>
        </div>
      </div>

      <div class="topbar-actions">
        <button class="search-trigger" type="button" data-action="open-search" aria-label="Search workspace">
          ${icon("search")}
          <span>Search workspace</span>
          <span class="search-shortcut">⌘K</span>
        </button>
        <button class="icon-btn" type="button" data-action="open-notifications" aria-label="Notifications" aria-expanded="false">
          ${icon("bell")}
          <span class="notification-dot" aria-hidden="true"></span>
        </button>
        <button class="topbar-avatar" type="button" data-action="open-account" aria-label="Open account menu">
          ${avatarMarkup(currentUserName(), "md")}
          ${icon("chevronDown")}
        </button>
      </div>
    </header>
  `;
}

function pageHeaderMarkup({ eyebrow, title, subtitle, actions }) {
  return `
    <section class="page-head">
      <div class="page-head-copy">
        <div class="page-eyebrow">${eyebrow}</div>
        <h1>${title}</h1>
        <p class="page-subtitle">${subtitle}</p>
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ""}
    </section>
  `;
}

function avatarStackMarkup(people, limit = 3, moreLabel) {
  const visible = people.slice(0, limit);
  const extra = typeof moreLabel === "number" ? moreLabel : Math.max(0, people.length - visible.length);
  return `
    <div class="avatar-stack" aria-label="${people.length} people">
      ${visible.map((person) => avatarMarkup(person.name, "sm")).join("")}
      ${extra > 0 ? `<span class="avatar sm avatar-more">+${extra}</span>` : ""}
    </div>
  `;
}

function transactionStatusChip(status) {
  const className = statusClassForTransaction(status);
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return `<span class="status ${className}">${label}</span>`;
}

function teamStatusBadge(member) {
  const info = statusInfo(member);
  return `<span class="status ${info.className}">${info.label}</span>`;
}

function emptyStateMarkup(title, text, iconName = "checkCircle") {
  return `
    <div class="table-empty">
      <span class="table-empty-icon">${icon(iconName)}</span>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
    </div>
  `;
}
