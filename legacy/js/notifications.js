(function () {
  "use strict";
  const J = window.Jovan, K = J.KEYS;
  function getMyNotifications() { const user = J.currentUser(); return user ? J.read(K.notifications, []).filter(function (item) { return item.userId === user.id; }) : []; }
  function renderDrawer() {
    let root = document.getElementById("notification-root"); if (!root) return;
    const notices = getMyNotifications();
    root.innerHTML = '<aside class="notification-drawer"><div class="drawer-heading"><h3>Your notifications</h3><button class="drawer-close" aria-label="Close notifications">×</button></div>' + (notices.length ? notices.map(function (item) { return '<article class="notification-item' + (item.read ? "" : " unread") + '"><strong>' + J.escapeHtml(item.title) + '</strong><div>' + J.escapeHtml(item.body) + '</div><small>' + new Date(item.at).toLocaleString() + '</small></article>'; }).join("") : '<p class="drawer-empty">' + (J.currentUser() ? "You’re all caught up." : 'Log in to see your notifications. <a href="auth.html">Log in ↗</a>') + "</p>") + '</aside>';
    root.querySelector(".drawer-close").addEventListener("click", function () { root.innerHTML = ""; });
    const all = J.read(K.notifications, []); let changed = false;
    all.forEach(function (item) { if (J.currentUser() && item.userId === J.currentUser().id && !item.read) { item.read = true; changed = true; } });
    if (changed) J.write(K.notifications, all);
    updateCount();
  }
  function updateCount() { const notices = getMyNotifications(); const count = notices.filter(function (item) { return !item.read; }).length; document.querySelectorAll(".notification-count").forEach(function (node) { node.textContent = count ? String(count) : ""; node.style.display = count ? "block" : "none"; }); }
  document.addEventListener("DOMContentLoaded", function () {
    J.whenReady().then(function () {
      document.querySelectorAll(".notification-trigger").forEach(function (button) { button.addEventListener("click", function () { const root = document.getElementById("notification-root"); if (root && root.querySelector(".notification-drawer")) root.innerHTML = ""; else renderDrawer(); }); });
      updateCount(); document.addEventListener("jovan:notifications", updateCount);
    });
  });
}());
