"use strict";

var account = null;
try { account = JSON.parse(localStorage.getItem("jovan.session") || "null"); } catch (error) {}
var target = account && account.role === "customer"
  ? "/customer-dashboard.html"
  : account && account.role === "admin"
    ? "/admin-dashboard.html"
    : "/JOVAN/vendor/index.html";
window.location.replace(target + window.location.search + window.location.hash);
