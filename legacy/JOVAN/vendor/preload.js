"use strict";

(function () {
  var savedTheme = null;
  try { savedTheme = localStorage.getItem("jovan.theme"); } catch (error) {}
  var systemDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  var theme = savedTheme === "light" || savedTheme === "dark" ? savedTheme : systemDark ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", theme);
  var themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = theme === "dark" ? "#1d1714" : "#f7f2e9";
  var account = null;
  try { account = JSON.parse(localStorage.getItem("jovan.session") || "null"); } catch (error) {}
  if (account && account.role === "admin") {
    window.location.replace("../../admin-dashboard.html");
    return;
  }
  if (account && account.role === "customer") {
    window.location.replace("../../marketplace.html");
    return;
  }
  if (!account || account.role !== "vendor") {
    window.location.replace("../../auth.html?mode=login&role=vendor&next=dashboard.html");
    return;
  }
  document.documentElement.classList.add("vendor-authorized");
  var legacyTab = new URLSearchParams(window.location.search).get("tab");
  var tabRoutes = { orders: "commerce", catalog: "products", analytics: "analytics", overview: "overview" };
  if (!window.location.hash && tabRoutes[legacyTab]) window.location.hash = "#/" + tabRoutes[legacyTab];
}());
