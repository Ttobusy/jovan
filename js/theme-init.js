// Applied before first paint so the chosen palette never flashes.
// Stores the visitor's choice ('system', a palette id, or 'custom').
(function () {
  // The vendor demo hides what only makes sense for a real account. See demo.js.
  if (/[?&]demo=1(&|$)/.test(location.search)) document.documentElement.setAttribute('data-demo', '');
  // Shown inside BizLedger: wear its colours. Only BizLedger may frame these pages.
  if (window.self !== window.top) {
    var mode = 'light';
    try { mode = sessionStorage.getItem('jovan.embed.mode') || 'light'; } catch (e) { /* storage blocked */ }
    var look = mode === 'dark' ? 'bizledger-dark' : 'bizledger';
    document.documentElement.setAttribute('data-embed', '');
    document.documentElement.setAttribute('data-theme', look);
    document.documentElement.setAttribute('data-theme-choice', look);
    return;
  }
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
      if (!vars) {
        // Fallback: build from the saved custom theme object.
        var t = JSON.parse(localStorage.getItem('jovan.customTheme') || 'null');
        if (t) {
          vars = {
            '--paper': t.paper, '--surface': t.surface, '--surface-2': t.surface2,
            '--ink': t.ink, '--ink-muted': t.inkMuted, '--on-primary': t.onPrimary,
            '--line': t.line, '--terracotta': t.accent, '--terracotta-strong': t.accentStrong,
            '--gold': t.gold, '--forest': t.forest, '--ochre': t.ochre, '--rust': t.rust, '--info': t.info
          };
        }
      }
      if (vars) {
        for (var prop in vars) {
          if (Object.prototype.hasOwnProperty.call(vars, prop) && /^--[a-z0-9-]+$/.test(prop) && typeof vars[prop] === 'string' && /^#[0-9a-f]{3,8}$/i.test(vars[prop])) {
            document.documentElement.style.setProperty(prop, vars[prop]);
          }
        }
      }
    } catch (e) { /* ignore bad custom palette */ }
  }
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-choice', choice);
}());
