// Included on every page before the page module.
import { initLayout } from './layout.js';
import { initHeader, initTheme } from './header.js';
import { initCopy } from './copy.js';

initTheme();
initLayout();
initCopy();
initHeader().catch((err) => console.warn('Header init:', err));
