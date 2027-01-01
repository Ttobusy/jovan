// JOVAN concierge - a floating support assistant available on every page.
// It answers from JOVAN help topics only: no API key, no account access,
// and it says so when it does not know.
import { escapeHtml } from './ui.js';

export const TOPICS = [
  {
    id: 'bizledger', title: 'What BizLedger is',
    keys: ['bizledger', 'biz ledger', 'bookkeeping', 'accounting', 'my books', 'track profit', 'bizledger free', 'bizledger cost', 'bizledger price', 'pay for bizledger'],
    answer: 'BizLedger keeps your business records: sales, stock, expenses, profit and who owes you. Once you connect it, your products appear there as you list them on JOVAN, with photo, price and stock, and each paid order is recorded as a sale, with JOVAN\'s commission as a cost. It has its own account, separate from JOVAN, and is free while your JOVAN store is connected. It is optional.',
    links: [['Connect it in Settings', 'vendor-settings.html#bizledger'], ['Open BizLedger from your dashboard', 'vendor-dashboard.html']]
  },
  {
    id: 'bizledger-connect', title: 'Connecting BizLedger',
    keys: ['connect bizledger', 'connect my bizledger', 'connect to bizledger', 'connect jovan to', 'link bizledger', 'bizledger key', 'how do i connect', 'bl_'],
    answer: '<ol style="margin:0;padding-left:18px"><li>In BizLedger, open Connect, make a key named JOVAN and copy it.</li><li>In JOVAN, open <a href="vendor-settings.html#bizledger">Settings</a>, paste the key in the BizLedger card and press Connect BizLedger.</li><li>Your business name appears when it works.</li></ol>Your products appear in BizLedger straight away. Orders paid after you connect are sent. Older ones are not. Do not share the key with anyone, including support.',
    links: [['BizLedger Connect', 'https://jdashboardy.vercel.app/connect'], ['JOVAN Settings', 'vendor-settings.html#bizledger']]
  },
  {
    id: 'bizledger-missing', title: 'An order is not in BizLedger',
    keys: ['not in bizledger', 'missing in bizledger', 'missing from bizledger', 'not showing in bizledger', 'bizledger not working', 'bizledger is not working', 'bizledger problem', 'bizledger disconnected', 'bizledger is disconnected', 'key refused', 'stock did not go down', 'stock not going down'],
    answer: 'Check that the order is marked paid and was paid after you connected. Then open the BizLedger card in <a href="vendor-settings.html#bizledger">Settings</a>: it shows what was sent, what is waiting and the reason for any problem. Press Send again if you see it. If it says Key refused, make a new key in BizLedger and paste it there, and the waiting orders are sent. Stock in BizLedger follows the stock number on JOVAN.',
    links: [['Check the connection', 'vendor-settings.html#bizledger'], ['Contact support', 'support.html?subject=BizLedger%20link#support-form']]
  },
  {
    id: 'bizledger-store', title: 'Run your store from BizLedger',
    keys: ['run my store from bizledger', 'manage my store from bizledger', 'manage jovan from bizledger', 'jovan from bizledger', 'jovan in bizledger', 'confirm order in bizledger', 'confirm an order in bizledger', 'confirm twice', 'orders in bizledger', 'jovan store in bizledger'],
    answer: 'Once the two are connected, open JOVAN store in BizLedger. Your products, orders, discounts, storefront, payments and settings are all there, and you do not sign in again. Confirm an order in one place only: the sale is recorded in your books by itself. Only the owner of the BizLedger business can open it.',
    links: [['JOVAN store in BizLedger', 'https://jdashboardy.vercel.app/store'], ['Connect BizLedger', 'vendor-settings.html#bizledger']]
  },
  {
    id: 'bizledger-products', title: 'Your products in BizLedger',
    keys: ['products in bizledger', 'product in bizledger', 'product to bizledger', 'products to bizledger', 'product show in bizledger', 'products show in bizledger', 'listing in bizledger', 'listings in bizledger', 'stock in bizledger', 'cost price'],
    answer: 'Add, edit, unlist or delete a product on JOVAN and BizLedger shows the same: name, photo, price, description, category and stock. In BizLedger, open the product and add its cost price, which JOVAN does not ask for, so your profit comes out right. If you sell one outside JOVAN, record it in BizLedger and lower the stock on JOVAN.',
    links: [['My products', 'vendor-products.html'], ['BizLedger Inventory', 'https://jdashboardy.vercel.app/inventory']]
  },
  {
    id: 'bizledger-refund', title: 'Refunds in BizLedger',
    keys: ['refund in bizledger', 'bizledger refund', 'refunded order in bizledger', 'refunds in bizledger', 'refund show in bizledger'],
    answer: 'When JOVAN records a full refund, the sale is cancelled in BizLedger. For a part refund the sale stays, and the money returned is recorded as a cost. Commission you have already paid to JOVAN stays as a cost.',
    links: [['Refund policy', 'refunds.html']]
  },
  {
    id: 'bizledger-privacy', title: 'What JOVAN sends to BizLedger',
    keys: ['what is sent to bizledger', 'sent to bizledger', 'send to bizledger', 'share with bizledger', 'disconnect bizledger', 'stop bizledger', 'remove bizledger', 'bizledger see my customers'],
    answer: 'Your product listings, and for each order the items, amounts, payment method, date and order number. Buyers\' names, phone numbers and addresses are not sent. To stop, press Disconnect in the BizLedger card in <a href="vendor-settings.html#bizledger">Settings</a>. What is already in BizLedger stays there.',
    links: [['JOVAN Settings', 'vendor-settings.html#bizledger'], ['Privacy policy', 'privacy.html']]
  },
  {
    id: 'visitors', title: 'Who visits your store',
    keys: ['visitor', 'store views', 'store visits', 'analytics', 'traffic', 'how many people'],
    answer: 'Your <a href="vendor-dashboard.html">dashboard</a> shows visitors, which app or site they came from, their city and device, and how many went on to buy. Visits are counted without cookies, and nobody is named. People who ask their browser not to be tracked are not counted.',
    links: [['Dashboard', 'vendor-dashboard.html'], ['Analytics', 'vendor-analytics.html']]
  },
  {
    id: 'share-store', title: 'Sharing your store link',
    keys: ['share my store', 'share store', 'copy store link', 'my store link', 'short link', 'share on whatsapp'],
    answer: 'Your short link looks like jovanon.vercel.app/s/your-store. Copy it from the store menu at the top of your workspace, or share it to WhatsApp from your dashboard. If you rename your link, the old one still brings people to your store.',
    links: [['Dashboard', 'vendor-dashboard.html']]
  },
  {
    id: 'proof-code', title: 'Your proof code',
    keys: ['proof code', 'narration', 'jp-', 'jc-', 'code for transfer', 'what code'],
    answer: 'Every order has a proof code like <strong>JP-7K3M9QXT-4</strong>. Put it in the narration when you transfer, so the store can match your money. It is on your order page. Bundle codes start with JB and commission codes with JC. It is not the reference from your bank, which you enter separately.',
    links: [['My orders', 'account.html']]
  },
  {
    id: 'compare', title: 'Comparing products',
    keys: ['compare'],
    answer: 'Open a product and add it to your compare list. You can put up to 4 side by side.',
    links: [['Compare', 'compare.html'], ['Marketplace', 'marketplace.html']]
  },
  {
    id: 'gift', title: 'Finding a gift',
    keys: ['gift', 'present for'],
    answer: 'On the <a href="marketplace.html">marketplace</a>, use Find a gift: choose a budget and a category, then press Show gifts.',
    links: [['Marketplace', 'marketplace.html']]
  },
  {
    id: 'appearance', title: 'Colours and lite mode',
    keys: ['lite mode', 'slow', 'save data', 'dark mode', 'light mode', 'change colour', 'change color', 'animation'],
    answer: 'In <a href="settings.html">Settings</a> you can pick a colour theme or make your own. On slow data, turn on Lite mode: it stops heavy animation and keeps pages light. Your choice is saved on that device.',
    links: [['Settings', 'settings.html']]
  },
  {
    id: 'rate-jovan', title: 'Rating JOVAN',
    keys: ['rate jovan', 'feedback', 'suggestion', 'review jovan'],
    answer: 'Open <a href="reviews.html">Rate JOVAN</a>, pick your stars and add a note if you like. It goes to the JOVAN team. To review something you bought, use your order page.',
    links: [['Rate JOVAN', 'reviews.html']]
  },
  {
    id: 'signup', title: 'Creating an account',
    keys: ['sign up', 'signup', 'create account', 'register', 'new account'],
    answer: 'Use <a href="auth.html?mode=signup">Create account</a> with your name, email and a password of 10+ characters. There is no confirmation email to wait for: you are signed in right away. Vendors pick "A vendor" to get the store workspace.',
    links: [['Create an account', 'auth.html?mode=signup'], ['I want to sell', 'auth.html?mode=signup&role=vendor']]
  },
  {
    id: 'confirm-email', title: 'Confirmation email',
    keys: ['confirm', 'confirmation email', 'verify email', 'email not confirmed', 'confirmation link'],
    answer: 'You do not need one. New accounts are confirmed straight away, so sign in with your email and password. If you made your account earlier and it still says your email is not confirmed, send support that email address.',
    links: [['Sign in', 'auth.html'], ['Contact support', 'support.html']]
  },
  {
    id: 'pay', title: 'Paying for an order',
    keys: ['how do i pay', 'payment', 'pay', 'transfer', 'checkout', 'account number'],
    answer: 'At checkout you pay the store directly by bank transfer: the account and your proof code are shown. Put the code in the narration, and after sending the money you upload your screenshot and transfer reference on the order page. Card payment is not available at the moment. Never send money outside a JOVAN order page.',
    links: [['How it works', 'how-it-works.html#payment']]
  },
  {
    id: 'pending', title: 'Order still pending',
    keys: ['pending', 'not confirmed', 'order status', 'paid but', 'still says'],
    answer: 'A bank transfer stays pending until the store (or JOVAN) confirms the money arrived. Once you have sent your screenshot and reference, the order is not cancelled for being late. Check the order in <a href="account.html">My account</a>. If it has been over 24 hours, send support the order number and transfer reference - never card details.',
    links: [['My orders', 'account.html'], ['Contact support', 'support.html']]
  },
  {
    id: 'proof', title: 'Screenshot and reference',
    keys: ['screenshot', 'proof', 'reference', 'receipt'],
    answer: 'For direct bank transfers, your screenshot and transfer reference are recorded with the order and reviewed by the store. They are not proof by themselves - the store confirms the money arrived. A screenshot alone never marks an order paid.',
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
    answer: 'JOVAN takes category-based commission (7-20%) only on successful sales - see <a href="pricing.html">Pricing</a>. When a customer pays you directly, you hold the money, so the commission becomes a charge in your Payouts page, paid to the JOVAN account. That account is for commission and bundle payments only: never send customer order money there.',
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
    answer: 'Contact the store first with your order number. If that does not solve it, send support the order number, what happened and photos. You paid the store directly, so the store sends the refund and JOVAN records it. See the <a href="refunds.html">refund policy</a>.',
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
    answer: 'Use the support form with the store link, order number and what happened. For anything urgent, also contact your bank. Never share card numbers or passwords.',
    links: [['Acceptable use', 'acceptable-use.html']]
  },
  {
    id: 'contact', title: 'Contacting a person',
    keys: ['contact', 'support', 'human', 'email', 'talk to someone'],
    answer: 'Send a message on the support page, or email orjijenickstar@gmail.com. We reply by email, usually within one business day. Your message also appears in the JOVAN admin inbox.',
    links: [['Send a message', 'support.html#support-form']]
  },
  {
    id: 'buy', title: 'Placing an order',
    keys: ['how do i buy', 'how to order', 'place an order', 'add to cart', 'buy something'],
    answer: 'Open a product from the <a href="marketplace.html">marketplace</a> or a store link, add it to your cart, then check out with your delivery details. You pay the store directly by transfer (screenshot + reference) . Your order page keeps the record.',
    links: [['Marketplace', 'marketplace.html'], ['Your cart', 'cart.html']]
  },
  {
    id: 'delivery-fee', title: 'Delivery fees',
    keys: ['delivery fee', 'shipping cost', 'how much is delivery', 'cost of delivery'],
    answer: 'Each store sets its own delivery fee, and it is added to your order total. If a store offers free delivery over an amount, that is applied automatically. The exact fee is on your order once it is placed.',
    links: []
  },
  {
    id: 'address', title: 'Changing your delivery address',
    keys: ['change address', 'delivery address', 'wrong address', 'update my address'],
    answer: 'Contact the store as soon as possible with your order number - once an order is with a courier the address cannot change. There is no address editor for placed orders yet, so support can help if the store cannot.',
    links: [['Contact support', 'support.html']]
  },
  {
    id: 'cancel-order', title: 'Cancelling an order',
    keys: ['cancel order', 'cancel my order', 'do not want it'],
    answer: 'Message the store first with your order number. If you have already paid, it becomes a refund request (see the <a href="refunds.html">refund policy</a>). JOVAN support can help if the store does not respond.',
    links: [['Refund policy', 'refunds.html']]
  },
  {
    id: 'discount', title: 'Discount codes',
    keys: ['discount', 'coupon', 'promo code', 'voucher'],
    answer: 'Enter the code at checkout. It is checked when the order is created, so an invalid or used-up code stops the order with a message. Codes can come from a store or from JOVAN.',
    links: []
  },
  {
    id: 'follow', title: 'Following and saving',
    keys: ['follow', 'saved', 'save an item', 'save item', 'wishlist', 'favourite', 'heart'],
    answer: 'Open a store and use Follow. Your followed stores appear on the marketplace and in <a href="account.html">your account</a>. Tap the heart on any product to save it. Saved items are in your account too, and they show if the price has dropped since you saved them.',
    links: [['Marketplace', 'marketplace.html']]
  },
  {
    id: 'reviews', title: 'Reviews and ratings',
    keys: ['review', 'rating', 'stars', 'leave a review'],
    answer: 'Only verified buyers can review, from the order page after payment. JOVAN checks each review before it is public, so a new review shows as pending. Vendors cannot delete a review they dislike.',
    links: [['My orders', 'account.html']]
  },
  {
    id: 'storefront', title: 'Editing your storefront',
    keys: ['store link', 'customise store', 'store design', 'theme', 'storefront editor', 'my store page'],
    answer: 'In <a href="vendor-storefront.html">Storefront</a> you can change your store name, link, tagline, story, logo, colours and headline. If you change the link, your old one keeps working. AI Studio can draft a new look.',
    links: [['Storefront', 'vendor-storefront.html'], ['AI Studio', 'ai-studio.html']]
  },
  {
    id: 'product-photos', title: 'Product photos',
    keys: ['upload image', 'product photo', 'image not showing', 'picture'],
    answer: 'Use JPEG, PNG or WebP up to 5MB each, and the first image becomes the cover. If an image does not show, check it uploaded in Products and try again - unsupported types are rejected with a message.',
    links: [['Products', 'vendor-products.html']]
  },
  {
    id: 'out-of-stock', title: 'Stock and sold out',
    keys: ['out of stock', 'stock', 'sold out', 'quantity left'],
    answer: 'Stock is set per product by the store and goes down with each order. A sold-out item cannot be added to the cart until the store restocks it. If stock looks wrong, the store can correct it in Products.',
    links: []
  },
  {
    id: 'multi-store', title: 'Buying from several stores',
    keys: ['multiple stores', 'different store', 'multi vendor', 'several vendors'],
    answer: 'Your cart can hold items from several stores, but paying a store directly only works when the cart is from one store (you transfer to that store). Place one order per store otherwise.',
    links: []
  },
  {
    id: 'plans', title: 'Pro and Featured plans',
    keys: ['pro plan', 'featured', 'upgrade', 'subscription'],
    answer: 'Pro and Featured are optional: Featured puts your products at the top of the marketplace and adds an offer bar, 10 AI drafts and a results report. Pro adds 20 AI drafts, up to 4 pinned products, sales reports, a list of customers to follow up on WhatsApp, and downloads of your orders and customers. Open <a href="bundle.html">Bundles</a> to choose one; JOVAN switches it on after your payment is matched.',
    links: [['Pricing', 'pricing.html']]
  },
  {
    id: 'ai-credits', title: 'AI credits',
    keys: ['ai credit', 'limit', 'usage', 'how many drafts'],
    answer: 'AI Studio includes 5 drafts a month on the free plan, 10 on Featured and 20 on Pro. Your remaining credits are shown in the studio and in <a href="vendor-settings.html">Settings</a>. Credits reset each month.',
    links: [['AI Studio', 'ai-studio.html']]
  },
  {
    id: 'change-email', title: 'Changing your email',
    keys: ['change email', 'update email', 'my email address'],
    answer: 'Changing the email on your account needs a confirmation link, and email delivery is currently down - contact support and we will help. Vendors can update contact details on their store separately.',
    links: [['Contact support', 'support.html']]
  },
  {
    id: 'safety', title: 'Staying safe',
    keys: ['safe', 'scam', 'phishing', 'is this legit', 'fraud'],
    answer: 'Pay only inside a JOVAN order page, never share your password, card number, OTP or bank login, and treat "pay me on WhatsApp first" as a warning sign. JOVAN never asks for your card details or your password.',
    links: [['Buyer protection', 'buyer-protection.html'], ['Acceptable use', 'acceptable-use.html']]
  },
  {
    id: 'coverage', title: 'Where you can shop',
    keys: ['which state', 'where do you deliver', 'coverage', 'do you deliver to', 'city'],
    answer: 'Stores are independent, so coverage depends on the store and the courier it uses - check with the store before ordering. JOVAN does not publish a fixed state list and does not deliver goods itself.',
    links: [['Marketplace', 'marketplace.html']]
  },
  {
    id: 'vendor-requirements', title: 'What you need to sell',
    keys: ['what do i need to sell', 'requirements', 'need a company', 'cac'],
    answer: 'Be 18+, give real contact details, and add a payout account. You do not need a registered company to open a store, but you must obey Nigerian consumer, tax and product rules for what you sell.',
    links: [['Vendor agreement', 'vendor-agreement.html'], ['Open a store', 'vendor-dashboard.html']]
  },
  {
    id: 'tax', title: 'Tax and VAT',
    keys: ['tax', 'vat', 'receipt for tax'],
    answer: 'Each vendor is responsible for their own tax on sales; JOVAN charges commission and its own tax treatment is being confirmed with advisers. Ask your accountant about VAT and record keeping - JOVAN keeps your order records for you.',
    links: [['Vendor agreement', 'vendor-agreement.html']]
  },
  {
    id: 'hidden-store', title: 'My store is not showing',
    keys: ['store not showing', 'not in marketplace', 'hidden store', 'invisible'],
    answer: 'A store appears in the marketplace only when it is published and it has active products. Check <a href="vendor-storefront.html">Storefront</a> for your status and <a href="vendor-products.html">Products</a> for active listings.',
    links: [['Storefront', 'vendor-storefront.html']]
  },
  {
    id: 'escrow', title: 'Does JOVAN hold my money?',
    keys: ['escrow', 'hold money', 'protected by jovan', 'where is my money'],
    answer: 'No. JOVAN is not an escrow or a bank. For direct payments the money goes straight to the store. JOVAN keeps the order record and helps with disputes, but does not hold customer money.',
    links: [['Buyer protection', 'buyer-protection.html']]
  },
  {
    id: 'order-status', title: 'My status looks wrong',
    keys: ['delivered but', 'status not updated', 'wrong status', 'still processing'],
    answer: 'The store updates fulfilment (processing, shipped, delivered) as it works. If it looks wrong, contact the store with your order number; JOVAN support can step in if they do not respond.',
    links: [['My orders', 'account.html'], ['Contact support', 'support.html']]
  },
  {
    id: 'order-number', title: 'Your order number',
    keys: ['order number', 'jv number', 'how do i find my order'],
    answer: 'It looks like JV261219-A1B2C3 and is on your order page and in My account. Keep it - support and the store use it to find your record.',
    links: [['My orders', 'account.html']]
  },
  {
    id: 'currency', title: 'Currency',
    keys: ['currency', 'dollar', 'usd', 'other money'],
    answer: 'JOVAN prices and pays in Nigerian Naira (NGN) only.',
    links: []
  },
  {
    id: 'bundles', title: 'Pro and Featured bundles',
    keys: ['bundle', 'bundles', 'pay for a bundle', 'bundle payment', 'bundle code', 'pro plan', 'featured plan', 'subscription', 'payment code', 'jb-'],
    answer: 'Open <a href="bundle.html">Bundles</a> to request Pro or Featured. The amount, the JOVAN account (Opay 08144438584, account name HADASSAH) and your proof code, which starts with JB, are shown. Put the code in the narration, then submit your screenshot, transfer reference and the amount you sent. Access switches on after the payment is matched, and your end date and weekly reminders appear on your dashboard.',
    links: [['Bundles', 'bundle.html'], ['Pricing', 'pricing.html']]
  },
  {
    id: 'card', title: 'Card payments',
    keys: ['card', 'debit card', 'mastercard', 'visa'],
    answer: 'Card payments are not available at the moment. You pay a store by bank transfer inside the order page. Never send card numbers or PINs to anyone, including JOVAN.',
    links: []
  }
];

const SUGGESTIONS = ['How do I buy?', 'How do I pay?', 'My order is pending', 'What is a proof code?', 'Open a store', 'Connect BizLedger', 'Share my store link', 'Commission', 'Delivery fee', 'Can I cancel my order?', 'Pro plan'];

/** The topic that fits a question best, or null. Words match from their start,
    so "vat" is not found in "private". */
const patterns = new Map(TOPICS.map((t) => [t, t.keys.map((k) => [k.length, new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)])]));
export function findTopic(question) {
  const q = String(question).toLowerCase().replace(/[\u2018\u2019]/g, "'");
  let best = null, bestScore = 0;
  for (const [topic, keys] of patterns) {
    let score = 0;
    for (const [length, pattern] of keys) if (pattern.test(q)) score += length;
    if (score > bestScore) { bestScore = score; best = topic; }
  }
  return bestScore >= 3 ? best : null;
}

const SPARK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2.5l2 7 6.5 2-6.5 2-2 7-2-7-6.5-2 6.5-2z"/></svg>';

export function initConciergeWidget() {
  if (document.getElementById('concierge-fab')) return;

  const fab = document.createElement('button');
  fab.id = 'concierge-fab';
  fab.type = 'button';
  fab.className = 'concierge-fab';
  fab.setAttribute('aria-label', 'JOVAN concierge');
  fab.setAttribute('aria-expanded', 'false');
  fab.setAttribute('aria-controls', 'concierge-panel');
  fab.innerHTML = `${SPARK}<span>JOVAN concierge</span>`;

  const panel = document.createElement('section');
  panel.id = 'concierge-panel';
  panel.className = 'concierge-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'JOVAN concierge');
  panel.innerHTML = `
    <div class="concierge-head">
      <div><span class="eyebrow" style="margin:0">JOVAN concierge</span><div class="small muted">Answers from JOVAN help topics</div></div>
      <button class="icon-btn" type="button" data-concierge-close aria-label="Close JOVAN concierge">×</button>
    </div>
    <div class="concierge-log" aria-live="polite"></div>
    <div class="concierge-sugg" aria-label="Suggested questions"></div>
    <form class="concierge-form">
      <input aria-label="Your question for the JOVAN concierge" placeholder="Ask about paying, orders, stores…" autocomplete="off" maxlength="300">
      <button class="btn btn-sm" type="submit">Ask</button>
    </form>`;

  document.body.append(fab, panel);

  const log = panel.querySelector('.concierge-log');
  const form = panel.querySelector('form');
  const input = form.querySelector('input');
  const chips = panel.querySelector('.concierge-sugg');
  const transcript = [];

  const bubble = (who, html) => {
    const el = document.createElement('div');
    el.className = `concierge-msg ${who}`;
    el.innerHTML = html;
    log.appendChild(el);
    // A long answer opens at its first line, not its last.
    log.scrollTop = who === 'bot' ? log.scrollTop + el.getBoundingClientRect().top - log.getBoundingClientRect().top - 12 : log.scrollHeight;
  };

  const links = (list) => list?.length
    ? `<div class="cluster" style="margin-top:8px">${list.map(([label, href]) =>
        `<a class="btn btn-sm btn-secondary" href="${escapeHtml(href)}"${href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${escapeHtml(label)}${href.startsWith('http') ? '<span class="sr-only"> (opens in a new tab)</span>' : ''}</a>`).join('')}</div>`
    : '';

  const ask = (question) => {
    const q = String(question || '').trim();
    if (!q) return;
    bubble('user', escapeHtml(q));
    input.value = '';
    transcript.push({ q });
    const topic = findTopic(q);
    setTimeout(() => {
      if (topic) {
        bubble('bot', `<strong>${escapeHtml(topic.title)}</strong><div style="margin:6px 0 0">${topic.answer}</div>${links(topic.links)}`);
      } else {
        bubble('bot', `I don't have an answer for that yet. Send it to support and a person will reply by email.
          <div style="margin-top:8px"><a class="btn btn-sm btn-secondary" href="support.html">Go to support</a></div>`);
      }
    }, 200);
  };

  const open = () => {
    panel.hidden = false;
    fab.setAttribute('aria-expanded', 'true');
    input.focus();
  };
  const close = () => {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    fab.focus();
  };

  fab.addEventListener('click', () => (panel.hidden ? open() : close()));
  panel.querySelector('[data-concierge-close]').addEventListener('click', close);
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  chips.innerHTML = SUGGESTIONS.map((s) => `<button class="chip" type="button">${escapeHtml(s)}</button>`).join('');
  chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) ask(b.textContent); });
  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });

  bubble('bot', 'Hello, I am the JOVAN concierge. Ask me about signing up, paying, orders, stores, commission or BizLedger. For your own account, use the support page.');
}
