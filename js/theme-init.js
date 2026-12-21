// Applied before first paint so the chosen palette never flashes.
// Stores the visitor's choice ('system', a palette id, or 'custom').
(function () {
  // JOVAN's signature look is the dark palette; "System" is still a choice in Settings.
  var choice = 'dark';
  try { choice = localStorage.getItem('jovan.theme') || 'dark'; } catch (e) { /* storage blocked */ }
  var resolved = choice;
  if (choice === 'system') {
    resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (choice === 'custom') {
    try {
      var vars = JSON.parse(localStorage.getItem('jovan.customVars') || 'null');
      if (vars) {
        for (var prop in vars) {
          if (Object.prototype.hasOwnProperty.call(vars, prop) && /^--[a-z0-9-]+$/.test(prop)) {
            document.documentElement.style.setProperty(prop, String(vars[prop]).slice(0, 60));
          }
        }
      }
    } catch (e) { /* ignore bad custom palette */ }
  }
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-choice', choice);
}());
