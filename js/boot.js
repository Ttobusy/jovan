// Included on every page before the page module.
import { initLayout } from './layout.js';
import { initHeader, initTheme } from './header.js';
import { initCopy } from './copy.js';
import { initConciergeWidget } from './concierge.js';
import { initDashboardShell } from './dashboard-shell.js';
import { initMotion } from './motion.js';
import { initStills } from './film.js';
import { embedded, initEmbed } from './embed.js';
import { demoOn } from './demo.js';
import { initDemoBar } from './demo-bar.js';

initEmbed();
initTheme();
initLayout();
initMotion();
initStills();
initCopy();
initDemoBar();
if (!embedded && !demoOn) initConciergeWidget();
await initDashboardShell().catch((err) => console.warn('Dashboard shell:', err));
initHeader().catch((err) => console.warn('Header init:', err));

// Offline shell (skipped on file:// previews).
if (!embedded && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker:', err.message));
  });
}
