// Behaviour for design-system.html only (kept external for the CSP).
document.getElementById('theme-btn').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('jovan.theme', next); } catch (e) { /* ignore */ }
});

const root = document.getElementById('toast-root');
const toast = document.createElement('div');
toast.className = 'toast success';
toast.textContent = 'This is a toast. It announces politely and leaves after five seconds.';
root.appendChild(toast);
setTimeout(() => toast.remove(), 5000);
