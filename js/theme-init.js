// Applied before first paint so the chosen palette never flashes.
// Stores the visitor's choice ('system' or a palette id); resolves it to a theme.
(function () {
  var choice = 'system';
  try { choice = localStorage.getItem('jovan.theme') || 'system'; } catch (e) { /* storage blocked */ }
  var resolved = choice;
  if (choice === 'system') {
    resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-choice', choice);
}());
