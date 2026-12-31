// Runs in <head>: decides, before first paint, whether this visitor gets the
// scroll film or the still version. Stills are the default without JavaScript.
(function () {
  var root = document.documentElement;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!calm && !root.classList.contains('lite-mode') && 'createImageBitmap' in window) root.classList.add('film-live');
}());
