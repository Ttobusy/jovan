// BizLedger opens this page with a pass. It signs the seller in, for this tab
// only, and goes straight to the page they asked for.
import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { embedded, PAGE, setMode, tellParent } from '../embed.js';

const given = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname); // the pass does not stay in the address

async function enter() {
  if (!embedded) { location.replace('vendor-dashboard.html'); return; }
  try { sessionStorage.setItem('jovan.embed.test', '1'); } catch {
    throw new Error('Your browser blocks JOVAN inside other sites. Open JOVAN in its own tab, or allow it in your browser settings.');
  }
  setMode(given.get('m'));
  const { token_hash: token } = await api('/api/vendor?action=bizledger-enter', { method: 'POST', body: { pass: given.get('t') } });
  const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: 'magiclink' });
  if (error) throw new Error('JOVAN could not sign you in. Try again.');
  const page = given.get('p') || '';
  location.replace(PAGE.test(page) ? page : 'vendor-dashboard.html');
}

enter().catch((err) => {
  document.getElementById('status').textContent = err.message;
  tellParent({ error: err.message });
});
