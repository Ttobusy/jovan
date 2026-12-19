// Applied before first paint so dark mode never flashes. No animation toggle.
try { document.documentElement.dataset.theme = localStorage.getItem('jovan.theme') || 'light'; } catch (e) { /* storage blocked */ }
