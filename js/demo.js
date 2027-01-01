// The vendor demo: the real seller pages, run on a made-up store.
// On while the address has ?demo=1, and only on the pages listed here. Nothing
// reaches JOVAN's database or API, and a signed-in seller's own store is never read.
const DEMO_PAGE = /(^|\/)(vendor-(dashboard|orders|products|storefront|marketing|customers|reviews|payouts|analytics|settings)|store)\.html$/;

/** The address as a demo address, or null when that page is not part of the demo. */
export function demoHref(href, base) {
  const url = new URL(href, base);
  if (url.origin !== new URL(base).origin || !DEMO_PAGE.test(url.pathname)) return null;
  url.searchParams.set('demo', '1');
  return url.href;
}

export const isDemoAddress = (href) => {
  const url = new URL(href);
  return DEMO_PAGE.test(url.pathname) && url.searchParams.get('demo') === '1';
};

export const demoOn = typeof window !== 'undefined' && window.self === window.top && isDemoAddress(location.href);

/** What a click leaves the demo for, in words, or '' when the link may open. */
export function blocked(href, base) {
  const url = new URL(href, base);
  if (url.hostname === 'wa.me' || url.protocol === 'mailto:' || url.protocol === 'tel:') return 'These customers are made up. In your own store, this opens a message to the customer.';
  if (url.origin !== new URL(base).origin) return '';
  if (/\/(ai-studio|bundle|account)\.html$/.test(url.pathname)) return 'This part needs your own store. Opening one is free.';
  if (/\/product\.html$/.test(url.pathname)) return 'This is a sample store, so its products cannot be bought.';
  return '';
}

/* The sample store is fetched only when the demo opens, so other pages do not
   carry it. Calls made before it arrives are noted and then made on it. */
let loading = null, ready = null;
export const loadDemo = () => (loading ||= import('./demo-data.js').then((m) => (ready = m.demo())));

function later(steps) {
  return new Proxy(() => {}, {
    get(_, name) {
      if (!steps.length && ready) return Reflect.get(ready.client, name);
      if (name !== 'then') return later([...steps, name]);
      if (!steps.length) return undefined; // the client itself is not something to wait for
      return (done, failed) => loadDemo().then((d) => steps.reduce(([self, at], s) => (Array.isArray(s) ? [null, at.apply(self, s)] : [at, at[s]]), [null, d.client])[1]).then(done, failed);
    },
    apply: (_, __, args) => later([...steps, args])
  });
}
export const demoClient = later([]);
