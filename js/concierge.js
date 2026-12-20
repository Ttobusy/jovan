// Ask JOVAN - a small support concierge that answers from JOVAN's help topics.
// It is deliberately local: no API key, no account data, no invented answers.
import { escapeHtml } from './ui.js';

const TOPICS = [
  {
    id: 'signup', title: 'Creating an account',
    keys: ['sign up', 'signup', 'create account', 'register', 'new account'],
    answer: 'Use <a href="auth.html?mode=signup">Create account</a> with your name, email and a password of 10+ characters. Email confirmation is temporarily paused, so you should be signed in right away. Vendors pick "A vendor" to get the store workspace.',
    links: [['Create an account', 'auth.html?mode=signup'], ['I want to sell', 'auth.html?mode=signup&role=vendor']]
  },
  {
    id: 'confirm-email', title: 'Confirmation email',
    keys: ['confirm', 'confirmation email', 'verify email', 'email not confirmed', 'confirmation link'],
    answer: 'Email delivery is currently having problems, so the confirmation email may not arrive. Your account can still be confirmed by an admin - send support your email address. Once confirmed you sign in normally.',
    links: [['Contact support', 'support.html']]
  },
  {
    id: 'pay', title: 'Paying for an order',
    keys: ['how do i pay', 'payment', 'pay', 'transfer', 'checkout', 'opay', 'account number'],
    answer: 'At checkout you pay the store directly by bank transfer: the account is shown, and after sending it you upload your screenshot and transfer reference on the order page. If Paystack is enabled you can also pay online. Never send money outside a JOVAN order page.',
    links: [['How it works', 'how-it-works.html#payment']]
  },
  {
    id: 'pending', title: 'Order still pending',
    keys: ['pending', 'not confirmed', 'order status', 'paid but', 'still says'],
    answer: 'A bank transfer stays pending until the store (or JOVAN) confirms the money arrived. Check the order in <a href="account.html">My account</a>. If it has been over 24 hours, send support the order number and transfer reference - never card details.',
    links: [['My orders', 'account.html'], ['Contact support', 'support.html']]
  },
  {
    id: 'proof', title: 'Screenshot and reference',
    keys: ['screenshot', 'proof', 'reference', 'receipt'],
    answer: 'For direct bank transfers, your screenshot and transfer reference are recorded with the order and reviewed by the store. They are not proof by themselves - the store confirms the money arrived. For Paystack payments, JOVAN never accepts a screenshot; it verifies automatically.',
    links: []
  },
  {
    id: 'store', title: 'Opening a store',
    keys: ['open a store', 'create store', 'start selling', 'vendor', 'sell', 'storefront', 'publish'],
    answer: 'Sign in, open <a href="vendor-dashboard.html">Vendor workspace</a> and create your store (name + link). Add products, then publish. Payout details go under Payouts; direct customer payments under Payouts → customer payment account.',
    links: [['Open your store', 'vendor-dashboard.html'], ['Vendor pricing', 'pricing.html']]
  },
  {
    id: 'commission', title: 'Commission and fees',
    keys: ['commission', 'fee', 'percentage', 'charges', 'how much does jovan take'],
    answer: 'JOVAN takes category-based commission (7-22%) only on successful sales - see <a href="pricing.html">Pricing</a>. When a customer pays you directly, you hold the money, so the commission becomes a charge in your Payouts page, paid to the JOVAN commission account. The account is commission-only: never send customer order money there.',
    links: [['Pricing and rates', 'pricing.html'], ['Payouts', 'vendor-payouts.html']]
  },
  {
    id: 'payout', title: 'Payouts and settlements',
    keys: ['payout', 'bank account', 'settlement', 'paid out', 'when do i get paid'],
    answer: 'Add your payout account in <a href="vendor-payouts.html">Payouts</a>. Settlements are recorded after delivery and the release window, then paid to your bank. Direct customer payments are different: the customer pays you, and you owe JOVAN the commission.',
    links: [['Payouts', 'vendor-payouts.html']]
  },
  {
    id: 'refund', title: 'Refunds and returns',
    keys: ['refund', 'return', 'money back', 'cancel order'],
    answer: 'Contact the store first with your order number. If that does not solve it, send support the order number, what happened and photos. Refunds are recorded by JOVAN and sent back from the JOVAN account or through Paystack. See the <a href="refunds.html">refund policy</a>.',
    links: [['Refund policy', 'refunds.html'], ['Buyer protection', 'buyer-protection.html']]
  },
  {
    id: 'delivery', title: 'Delivery',
    keys: ['delivery', 'shipping', 'courier', 'not delivered', 'where is my order'],
    answer: 'Delivery is arranged with the store that sells the item. Keep your order number and contact the store for updates. If a store does not deliver, contact support and we will help you escalate.',
    links: [['Contact support', 'support.html']]
  },
  {
    id: 'ai', title: 'AI Studio',
    keys: ['ai studio', 'ai', 'storefront design', 'template', 'generate'],
    answer: 'AI Studio drafts your storefront copy and look: describe your business, choose a mood, generate, then publish or edit it. Real AI is used when JOVAN has an AI provider key; otherwise you get a clearly-labelled template draft. Monthly credits are shown in the studio and your settings.',
    links: [['Open AI Studio', 'ai-studio.html']]
  },
  {
    id: 'password', title: 'Password and sign-in',
    keys: ['password', 'forgot', 'reset', 'cannot sign in', 'cant sign in', 'login'],
    answer: 'Signed in? Change it at <a href="password-reset.html">Change password</a>. Signed out? Email reset is temporarily unavailable - contact support. Sign-in otherwise uses your email and password.',
    links: [['Sign in', 'auth.html'], ['Change password', 'password-reset.html']]
  },
  {
    id: 'delete', title: 'Closing a store or account',
    keys: ['delete', 'close store', 'deactivate', 'remove my account'],
    answer: 'Vendors can delete their store in <a href="vendor-settings.html">Settings → Delete my store</a>. For account deletion, contact support - paid order records are kept for accounting and disputes.',
    links: [['Vendor settings', 'vendor-settings.html']]
  },
  {
    id: 'report', title: 'Report a store',
    keys: ['report', 'scam', 'fake', 'abuse', 'fraud'],
    answer: 'Use the support form below with the store link, order number and what happened. For anything urgent, also contact your bank. Never share card numbers or passwords.',
    links: [['Acceptable use', 'acceptable-use.html']]
  },
  {
    id: 'contact', title: 'Contacting a person',
    keys: ['contact', 'support', 'human', 'email', 'talk to someone'],
    answer: 'Send a message with the form below, or email orjijenickstar@gmail.com. We reply by email, usually within one business day. Your message also appears in the JOVAN admin inbox.',
    links: [['Send a message', '#support-form']]
  }
];

const SUGGESTIONS = ['How do I sign up?', 'How do I pay?', 'My order is pending', 'Open a store', 'Commission', 'I cannot get the confirmation email', 'Refunds'];

export function initConcierge() {
  const log = document.getElementById('concierge-log');
  const form = document.getElementById('concierge-form');
  const input = document.getElementById('concierge-input');
  const chips = document.getElementById('concierge-suggestions');
  if (!log || !form) return;

  const transcript = [];

  function bubble(who, html) {
    const el = document.createElement('div');
    el.style.cssText = who === 'user'
      ? 'justify-self:end;max-width:85%;background:var(--ink);color:var(--paper);padding:10px 14px;border-radius:14px 14px 4px 14px;font-size:.9rem'
      : 'justify-self:start;max-width:92%;background:var(--surface-2);padding:12px 14px;border-radius:14px 14px 14px 4px;font-size:.9rem';
    el.innerHTML = html;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function links(list) {
    if (!list?.length) return '';
    return `<div class="cluster" style="margin-top:8px">${list.map(([label, href]) =>
      `<a class="btn btn-sm btn-secondary" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join('')}</div>`;
  }

  function match(question) {
    const q = question.toLowerCase();
    let best = null;
    let bestScore = 0;
    for (const topic of TOPICS) {
      let score = 0;
      for (const key of topic.keys) if (q.includes(key)) score += key.length;
      if (score > bestScore) { bestScore = score; best = topic; }
    }
    return bestScore >= 3 ? best : null;
  }

  function ask(question) {
    const q = question.trim();
    if (!q) return;
    bubble('user', escapeHtml(q));
    input.value = '';
    transcript.push({ q });
    const topic = match(q);
    setTimeout(() => {
      if (topic) {
        bubble('bot', `<strong>${escapeHtml(topic.title)}</strong><p style="margin:6px 0 0">${topic.answer}</p>${links(topic.links)}`);
        transcript.push({ a: topic.title });
      } else {
        bubble('bot', `I don't have an answer for that yet. Send it to support and a person will reply by email.
          <div style="margin-top:8px"><button class="btn btn-sm btn-secondary" type="button" data-escalate>Send this to support</button></div>`);
      }
    }, 220);
  }

  chips.innerHTML = SUGGESTIONS.map((s) => `<button class="chip" type="button">${escapeHtml(s)}</button>`).join('');
  chips.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn) ask(btn.textContent);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(input.value);
  });

  log.addEventListener('click', (e) => {
    if (!e.target.closest('[data-escalate]')) return;
    const last = [...transcript].reverse().find((t) => t.q)?.q || 'Support question';
    const subject = document.getElementById('sp-subject');
    const message = document.getElementById('sp-message');
    if (subject) subject.value = last.slice(0, 140);
    if (message) {
      message.value = `Question: ${last}\n\n(Asked through the JOVAN concierge. Add any order number or details here.)`;
      message.focus();
      message.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  bubble('bot', 'Hello. Ask me about signing up, paying, orders, stores or commission. I answer from JOVAN help topics - for your account, send a message on the right.');
}
