// Lite mode: reduces motion/weight on slow connections or by choice.
(function () {
  var on = false;
  try { on = localStorage.getItem('jovan.lite') === '1'; } catch (e) {}
  try {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!on && c && (c.saveData || /2g/.test(String(c.effectiveType || '')))) on = true;
  } catch (e) {}
  if (on) document.documentElement.classList.add('lite-mode');
}());
