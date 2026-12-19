/* Runs in <head> before styles paint. CSP-safe. */
var jovanMotion = "on";
try {
  var savedMotion = localStorage.getItem("jovan-motion");
  if (savedMotion === "off" || savedMotion === "on") {
    jovanMotion = savedMotion;
  } else if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    jovanMotion = "off";
  }
} catch (e) {}
document.documentElement.setAttribute("data-motion", jovanMotion);
document.documentElement.classList.add("js-reveal");
