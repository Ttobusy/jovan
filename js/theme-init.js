// Applied before first paint so the chosen palette never flashes.
// Stores the visitor's choice ('system', a palette id, or 'custom').
(function () {
  var choice = 'system';
  try { choice = localStorage.getItem('jovan.theme') || 'system'; } catch (e) { /* storage blocked */ }
  var resolved = choice;
  if (choice === 'system') {
    resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (choice === 'custom') {
    try {
      var c = JSON.parse(localStorage.getItem('jovan.customTheme') || 'null');
      if (c && c.paper && c.ink && c.accent) {
        var root = document.documentElement;
        root.style.setProperty('--paper', c.paper);
        root.style.setProperty('--ink', c.ink);
        root.style.setProperty('--terracotta', c.accent);
        root.style.setProperty('--on-primary', c.onPrimary || '#fffaf3');
      }
    } catch (e) { /* ignore bad custom palette */ }
  }
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-choice', choice);
}());
