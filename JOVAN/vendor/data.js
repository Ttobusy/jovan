/* =========================================================
   JOVAN — shared data, formatting helpers and iconography
   ========================================================= */

const STORAGE_KEYS = {
  data: "jovan.workspace.v2",
  session: "jovan.session.v1",
  sessionTab: "jovan.session.tab.v1"
};

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: "dashboard", sub: "Your vendor business at a glance" },
  { id: "commerce", label: "Commerce", icon: "creditCard", sub: "Paystack payments, customers, orders and payouts" },
  { id: "stores", label: "My storefronts", icon: "storefront", sub: "Create, edit and publish your stores" },
  { id: "products", label: "Products", icon: "package", sub: "Catalog profitability and stock checks" },
  { id: "marketing", label: "Marketing", icon: "megaphone", sub: "Promotions, broadcasts, reviews and audience" },
  { id: "vendors", label: "Vendors", icon: "storefront", sub: "Storefronts, products and seller payouts" },
  { id: "transactions", label: "Transactions", icon: "transactions", sub: "Review and manage spend requests" },
  { id: "spending", label: "Spending", icon: "wallet", sub: "Budgets, rules and corporate cards" },
  { id: "team", label: "Team", icon: "users", sub: "Check-ins, attendance and people" },
  { id: "analytics", label: "Analytics", icon: "chart", sub: "Cash flow, categories and trends" },
  { id: "aistudio", label: "AI Studio", icon: "sparkles", sub: "Stores created on JOVAN, monitored by you" },
  { id: "pricing", label: "Vendor pricing", icon: "wallet", sub: "Category fees and payout terms" },
  { id: "account", label: "Account", icon: "settings", sub: "Profile, payout details and account security" }
];

const CATEGORY_META = {
  Platform: { icon: "code", color: "#d8b283" },
  Payroll: { icon: "users", color: "#6b4028" },
  Travel: { icon: "plane", color: "#d58a4b" },
  "Vendor success": { icon: "userPlus", color: "#c9a98a" },
  Marketing: { icon: "megaphone", color: "#e2b668" },
  Office: { icon: "building", color: "#d8c8b5" },
  Meals: { icon: "coffee", color: "#c7847b" },
  Equipment: { icon: "camera", color: "#b9a48c" }
};

const CATEGORY_ORDER = ["Payroll", "Platform", "Travel", "Vendor success", "Marketing", "Office", "Meals", "Equipment"];

const VENDOR_CATEGORIES = [
  "Home & lifestyle",
  "Jewelry",
  "Coffee & pantry",
  "Art & prints",
  "Ceramics",
  "Stationery",
  "Outdoor & utility",
  "Apparel",
  "Florals"
];

const VENDOR_ACCENTS = ["#e7d4b8", "#d8b283", "#f0c9a6", "#e2b668", "#c9b39a", "#d58a4b", "#eadfe2", "#d8c8b5", "#e5e1d9"];

const CASHFLOW = {
  "7D": {
    title: "Last 7 days",
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    inflow: [6400, 8200, 5100, 9400, 7600, 3200, 2100],
    outflow: [2800, 3400, 6200, 2900, 4100, 1800, 1200]
  },
  "30D": {
    title: "Last 30 days",
    labels: ["Nov 14", "Nov 17", "Nov 20", "Nov 23", "Nov 26", "Nov 29", "Dec 2", "Dec 5", "Dec 9", "Dec 12"],
    inflow: [8200, 6900, 7600, 9400, 8700, 10200, 9100, 7800, 8600, 5200],
    outflow: [5100, 4600, 5900, 4800, 6400, 7200, 6100, 4200, 5800, 3900]
  },
  "3M": {
    title: "Last 3 months",
    labels: ["Oct 1", "Oct 8", "Oct 15", "Oct 22", "Nov 1", "Nov 8", "Nov 15", "Nov 22", "Dec 1", "Dec 5", "Dec 9", "Dec 12"],
    inflow: [14200, 15800, 13600, 17200, 16400, 14900, 18600, 17100, 19200, 21400, 19800, 17600],
    outflow: [9800, 11200, 10400, 12600, 11800, 10600, 13200, 12400, 13800, 14900, 14200, 12100]
  }
};

// Seed cash-flow values are demo USD figures scaled into Naira for a realistic ledger.
Object.values(CASHFLOW).forEach((dataset) => {
  dataset.inflow = dataset.inflow.map((value) => value * 1000);
  dataset.outflow = dataset.outflow.map((value) => value * 1000);
});

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  storefront: '<path d="M3.5 9.5 5 4h14l1.5 5.5"/><path d="M4.5 9.5V20h15V9.5"/><path d="M3.5 9.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5"/><path d="M9.5 20v-5h5v5"/>',
  package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4.3 7.7 7.7 4.4 7.7-4.4"/><path d="M12 12.1V21"/><path d="M8 5.2 16 10"/>',
  transactions: '<path d="M4 7h14"/><path d="m14 3 4 4-4 4"/><path d="M20 17H6"/><path d="m10 13-4 4 4 4"/>',
  wallet: '<path d="M4.5 7.5A2.5 2.5 0 0 1 7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2.5 2.5 0 0 1-2.5-2.5z"/><path d="M4.5 9H19"/><path d="M15.5 13h.01"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 3-4 3 2 5-6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9a2.8 2.8 0 0 1 5.5 1c0 1.9-2.9 2.2-2.9 4"/><path d="M12 17.5h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.97 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3v-4h.08A1.7 1.7 0 0 0 4.6 8.94a1.7 1.7 0 0 0-.34-1.88L4.2 7l2.83-2.83.06.06a1.7 1.7 0 0 0 1.88.34A1.7 1.7 0 0 0 10 3.01V3h4v.08a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.06-.06L19.8 7l-.06.06a1.7 1.7 0 0 0-.34 1.88A1.7 1.7 0 0 0 20.96 10H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m14 7 5 5-5 5"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
  arrowUp: '<path d="m6 15 6-6 6 6"/>',
  arrowDown: '<path d="m6 9 6 6 6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  shield: '<path d="M12 3 4.5 6v5c0 4.8 3.2 8 7.5 10 4.3-2 7.5-5.2 7.5-10V6z"/><path d="m9 12 2 2 4-4"/>',
  eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  eyeOff: '<path d="m3 3 18 18"/><path d="M10.6 6.2A10 10 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.2 3.8"/><path d="M6.5 6.5A17 17 0 0 0 2.5 12s3.5 6 9.5 6a10 10 0 0 0 4.1-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  sparkles: '<path d="m12 3 1.4 4.2L17.5 8.5l-4.1 1.3L12 14l-1.4-4.2-4.1-1.3 4.1-1.3z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/><path d="m5 14 .7 1.8L7.5 16.5l-1.8.7L5 19l-.7-1.8-1.8-.7 1.8-.7z"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  userCheck: '<path d="M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
  mapPin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  coffee: '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 9h2.5a2.5 2.5 0 0 1 0 5H17"/><path d="M7 3v2M11 3v2"/>',
  plane: '<path d="M21 16 3 21l4.5-7L3 7l18 5-5 2z"/><path d="m7.5 14 5-2"/>',
  megaphone: '<path d="m3 11 18-6v14L3 13z"/><path d="M7 15v4a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-2"/>',
  code: '<path d="m8 9-4 3 4 3"/><path d="m16 9 4 3-4 3"/><path d="m14 5-4 14"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h.01M12 7h.01M16 7h.01M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M10 21v-3h4v3"/>',
  camera: '<path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
  creditCard: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M7 15h3"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>',
  logout: '<path d="M10 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h5"/><path d="M15 8l4 4-4 4"/><path d="M19 12H9"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  filter: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6"/>',
  inbox: '<path d="M4 4h16v16H4z"/><path d="M4 13h5l2 3h2l2-3h5"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/>',
  userPlus: '<path d="M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  eyeOutline: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  pie: '<path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M12 3a9 9 0 0 1 9 9h-9z"/>'
};

/* ---------- tiny formatting & safety helpers ---------- */

function icon(name, className = "") {
  const paths = ICONS[name] || ICONS.info;
  return '<svg' + (className ? ' class="' + className + '"' : "") + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + "</svg>";
}

function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function brandMarkup(variant = "on-light") {
  const mark = '<span class="brand-mark ' + variant + '" aria-hidden="true"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 5.5h13"/><path d="M15.8 5.5v12.2a5.2 5.2 0 0 1-10.4 0"/></svg></span>';
  return '<span class="brand">' + mark + '<span class="brand-word">jovan</span></span>';
}

function initials(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function hashString(value) {
  let hash = 0;
  const text = String(value || "");
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

const AVATAR_PALETTE = [
  { bg: "#e8e2d2", fg: "#5b5544" },
  { bg: "#e1edda", fg: "#3f6048" },
  { bg: "#f2dfd2", fg: "#81543e" },
  { bg: "#dfe8f1", fg: "#425c79" },
  { bg: "#eee5c9", fg: "#6d5a2e" },
  { bg: "#eadfe2", fg: "#725059" },
  { bg: "#dcece7", fg: "#3d6358" },
  { bg: "#e5e1d9", fg: "#5b5549" }
];

function avatarMarkup(name, size = "md", extraClass = "") {
  const palette = AVATAR_PALETTE[hashString(name) % AVATAR_PALETTE.length];
  return '<span class="avatar ' + size + (extraClass ? " " + extraClass : "") + '" style="background:' + palette.bg + ";color:" + palette.fg + '" title="' + esc(name) + '" aria-hidden="true">' + esc(initials(name)) + "</span>";
}

function firstName(name) {
  return String(name || "there").trim().split(/\s+/)[0] || "there";
}

function titleCase(value) {
  return String(value || "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((part) => part ? part[0].toUpperCase() + part.slice(1).toLowerCase() : "")
    .join(" ");
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "storefront";
}

function formatNumber(value, decimals = 0) {
  return new Intl.NumberFormat("en-NG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(Number(value) || 0);
}

function formatCurrency(value, decimals = 0) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(Number(value) || 0);
}

function formatCompactCurrency(value) {
  const amount = Number(value) || 0;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "₦" + (abs / 1000000).toFixed(abs >= 10000000 ? 0 : 1).replace(/\.0$/, "") + "m";
  if (abs >= 1000) return sign + "₦" + (abs / 1000).toFixed(abs >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k";
  return sign + "₦" + formatNumber(abs);
}

function moneyParts(value) {
  const formatted = Math.abs(Number(value) || 0).toFixed(2);
  const [whole, decimals] = formatted.split(".");
  return { sign: Number(value) < 0 ? "-" : "", symbol: "₦", whole: formatNumber(Number(whole)), decimals };
}

function naira(value) {
  return Number(value) || 0;
}

function paystackFee(amount) {
  const value = Math.max(0, Number(amount) || 0);
  if (!value) return 0;
  return Math.min(2000, Math.round(value * 0.015 + 100));
}

function plural(count, singular, pluralForm) {
  return count === 1 ? singular : (pluralForm || singular + "s");
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function formatShortDate(iso, includeTime = false) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const today = startOfDay(new Date());
  const target = startOfDay(date);
  const days = Math.round((today - target) / 86400000);
  let day;
  if (days === 0) day = "Today";
  else if (days === 1) day = "Yesterday";
  else if (days > 1 && days < 7) day = date.toLocaleDateString("en-US", { weekday: "short" });
  else day = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return includeTime ? day + " · " + formatTime(iso) : day;
}

function formatDateFull(date = new Date()) {
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

function formatRelativeTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diff = Date.now() - date.getTime();
  const mins = Math.max(0, Math.floor(diff / 60000));
  if (mins < 1) return "Just now";
  if (mins < 60) return mins + "m ago";
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return days + "d ago";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function companyFromEmail(email) {
  const domain = String(email || "").split("@")[1] || "";
  const generic = ["gmail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "aol.com", "protonmail.com"];
  if (!domain || generic.includes(domain.toLowerCase())) return "Your business";
  const root = domain.split(".")[0];
  return titleCase(root) + (domain.split(".").length > 2 ? "" : "");
}

function nameFromEmail(email) {
  const local = String(email || "").split("@")[0].split("+")[0];
  const pieces = local.split(/[._-]+/).filter(Boolean);
  if (!pieces.length) return "Workspace owner";
  return pieces.map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(" ");
}

function businessInitials(name) {
  const parts = String(name || "JOVAN").replace(/&/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function statusInfo(member) {
  if (!member || member.status === "out") return { label: "Away", className: "off" };
  if (member.status === "break") return { label: "On break", className: "break" };
  if (member.status === "remote" || member.location === "Remote") return { label: "Remote", className: "remote" };
  return { label: "On site", className: "onsite" };
}

function statusClassForTransaction(status) {
  if (status === "approved") return "approved";
  if (status === "declined") return "declined";
  return "pending";
}

function categoryColor(category) {
  return (CATEGORY_META[category] && CATEGORY_META[category].color) || "#d8d4ca";
}

function categoryIcon(category) {
  return (CATEGORY_META[category] && CATEGORY_META[category].icon) || "wallet";
}

function vendorStatusInfo(status) {
  if (status === "live") return { label: "Live", className: "approved" };
  if (status === "onboarding") return { label: "Onboarding", className: "review" };
  if (status === "review") return { label: "In review", className: "pending" };
  if (status === "paused") return { label: "Paused", className: "off" };
  return { label: titleCase(status || "Draft"), className: "off" };
}

function sparkline(values, color = "#285446") {
  const width = 76;
  const height = 28;
  const pad = 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || 1;
  const points = values.map((value, index) => {
    const x = pad + (index / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((value - min) / spread) * (height - pad * 2);
    return [x, y];
  });
  const path = points.map((point, index) => (index === 0 ? "M" : "L") + point[0].toFixed(1) + " " + point[1].toFixed(1)).join(" ");
  const last = points[points.length - 1];
  return '<svg class="sparkline" viewBox="0 0 ' + width + " " + height + '" fill="none" aria-hidden="true"><path d="' + path + '" stroke="' + color + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2" fill="' + color + '"/></svg>';
}

/* ---------- seed data ---------- */

function dateAt(daysAgoValue, hours, minutes) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgoValue);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

function createSeedData() {
  const team = [
    { id: "maya", name: "Maya Chen", role: "Marketplace lead", email: "maya@jovan.co", status: "in", checkinAt: dateAt(0, 7, 48), location: "Studio", hoursWeek: 34.2 },
    { id: "noah", name: "Noah Williams", role: "Storefront designer", email: "noah@jovan.co", status: "in", checkinAt: dateAt(0, 8, 42), location: "Studio", hoursWeek: 31.5 },
    { id: "priya", name: "Priya Shah", role: "Vendor success lead", email: "priya@jovan.co", status: "remote", checkinAt: dateAt(0, 9, 4), location: "Remote", hoursWeek: 29.0 },
    { id: "eli", name: "Eli Brooks", role: "Platform engineer", email: "eli@jovan.co", status: "break", checkinAt: dateAt(0, 8, 55), location: "Studio", hoursWeek: 30.8 },
    { id: "sofia", name: "Sofia Reyes", role: "Seller growth lead", email: "sofia@jovan.co", status: "out", checkinAt: null, location: "Remote", hoursWeek: 22.4 },
    { id: "marcus", name: "Marcus Lee", role: "Payouts analyst", email: "marcus@jovan.co", status: "in", checkinAt: dateAt(0, 7, 58), location: "Studio", hoursWeek: 33.1 },
    { id: "amara", name: "Amara Okafor", role: "Brand designer", email: "amara@jovan.co", status: "out", checkinAt: null, location: "Studio", hoursWeek: 18.6 },
    { id: "jon", name: "Jon Bell", role: "Platform engineer", email: "jon@jovan.co", status: "remote", checkinAt: dateAt(0, 9, 12), location: "Remote", hoursWeek: 28.5 },
    { id: "rina", name: "Rina Patel", role: "Catalog producer", email: "rina@jovan.co", status: "in", checkinAt: dateAt(0, 8, 31), location: "Studio", hoursWeek: 32.0 }
  ];

  const transactions = [
    { id: "TXN-2841", merchant: "Figma", category: "Platform", amount: 144.00, requester: "Maya Chen", createdAt: dateAt(0, 9, 42), status: "pending", account: "Design team •••• 4821", note: "Additional seats for the storefront review team." },
    { id: "TXN-2840", merchant: "Moonrise Studio", category: "Marketing", amount: 1240.00, requester: "Priya Shah", createdAt: dateAt(0, 8, 15), status: "pending", account: "Marketing •••• 7304", note: "Winter campaign photography for the seller storefronts." },
    { id: "TXN-2839", merchant: "Uber for Business", category: "Travel", amount: 86.40, requester: "Noah Williams", createdAt: dateAt(1, 18, 42), status: "pending", account: "Design team •••• 4821", note: "Studio visit to Paper & Grain for their storefront shoot." },
    { id: "TXN-2838", merchant: "Luma Photo Supply", category: "Equipment", amount: 2840.00, requester: "Eli Brooks", createdAt: dateAt(1, 16, 20), status: "pending", account: "Vendor ops •••• 1268", note: "Lighting kit for next week's seller product shoots." },
    { id: "TXN-2837", merchant: "Sweetgreen", category: "Meals", amount: 68.25, requester: "Sofia Reyes", createdAt: dateAt(1, 13, 10), status: "pending", account: "Team card •••• 9205", note: "Working lunch with the vendor success team." },
    { id: "TXN-2836", merchant: "Amazon Web Services", category: "Platform", amount: 482.14, requester: "Maya Chen", createdAt: dateAt(2, 10, 12), status: "approved", account: "Vendor ops •••• 1268", note: "Monthly hosting for the JOVAN storefront platform." },
    { id: "TXN-2835", merchant: "WeWork", category: "Office", amount: 1200.00, requester: "Priya Shah", createdAt: dateAt(3, 9, 0), status: "approved", account: "Vendor ops •••• 1268", note: "Studio membership — December." },
    { id: "TXN-2834", merchant: "Delta Air Lines", category: "Travel", amount: 624.00, requester: "Noah Williams", createdAt: dateAt(4, 14, 15), status: "approved", account: "Design team •••• 4821", note: "Round trip for the seller workshop in Seattle." },
    { id: "TXN-2833", merchant: "Canva", category: "Marketing", amount: 149.00, requester: "Priya Shah", createdAt: dateAt(5, 11, 32), status: "approved", account: "Marketing •••• 7304", note: "Storefront launch templates renewal." },
    { id: "TXN-2832", merchant: "Notion", category: "Platform", amount: 96.00, requester: "Maya Chen", createdAt: dateAt(6, 15, 18), status: "approved", account: "Vendor ops •••• 1268", note: "Vendor operations workspace plan." },
    { id: "TXN-2831", merchant: "TaskRabbit", category: "Vendor success", amount: 350.00, requester: "Eli Brooks", createdAt: dateAt(7, 12, 20), status: "declined", account: "Vendor ops •••• 1268", note: "Extra hands for the seller market setup." },
    { id: "TXN-2830", merchant: "Fern & Frond", category: "Office", amount: 210.00, requester: "Sofia Reyes", createdAt: dateAt(8, 10, 5), status: "declined", account: "Studio card •••• 5572", note: "Reception arrangement for the vendor open house." }
  ];

  const vendors = [
    {
      id: "aster-and-co", name: "Aster & Co.", owner: "June Park", category: "Home & lifestyle", handle: "aster.jovan.store",
      status: "live", products: 48, sales: 18420, orders: 312, payoutDue: 2840, accent: "#d9f99d", tags: ["Candles", "Textiles", "Ceramics"],
      topProducts: [{ name: "Hinoki Candle", price: 38 }, { name: "Linen Throw", price: 96 }, { name: "Stoneware Vase", price: 64 }]
    },
    {
      id: "northwind-goods", name: "Northwind Goods", owner: "Theo Marsh", category: "Outdoor & utility", handle: "northwind.jovan.store",
      status: "live", products: 36, sales: 24800, orders: 428, payoutDue: 3120, accent: "#a9c4df", tags: ["Packs", "Tools", "Camp"],
      topProducts: [{ name: "Trail Pack", price: 145 }, { name: "Field Knife", price: 72 }, { name: "Camp Mug", price: 28 }]
    },
    {
      id: "selene-studio", name: "Selene Studio", owner: "Mina Okafor", category: "Jewelry", handle: "selene.jovan.store",
      status: "live", products: 27, sales: 14260, orders: 196, payoutDue: 1980, accent: "#f1bd9f", tags: ["Rings", "Earrings", "Gold"],
      topProducts: [{ name: "Signet Ring", price: 88 }, { name: "Drop Earrings", price: 64 }, { name: "Chain Bracelet", price: 120 }]
    },
    {
      id: "sunday-press", name: "Sunday Press", owner: "Elena Ruiz", category: "Coffee & pantry", handle: "sundaypress.jovan.store",
      status: "live", products: 16, sales: 11300, orders: 240, payoutDue: 1450, accent: "#dfc171", tags: ["Coffee", "Pantry"],
      topProducts: [{ name: "House Blend", price: 22 }, { name: "Pour-over Kit", price: 48 }, { name: "Cinnamon Sticks", price: 12 }]
    },
    {
      id: "coastal-studio", name: "Coastal Studio", owner: "Iris Bennett", category: "Art & prints", handle: "coastal.jovan.store",
      status: "live", products: 22, sales: 9640, orders: 141, payoutDue: 1120, accent: "#b6cbe3", tags: ["Prints", "Frames"],
      topProducts: [{ name: "Coastline Print", price: 55 }, { name: "Oak Frame", price: 42 }, { name: "Tide Study", price: 38 }]
    },
    {
      id: "loam-and-clay", name: "Loam & Clay", owner: "Arjun Mehta", category: "Ceramics", handle: "loamandclay.jovan.store",
      status: "live", products: 19, sales: 7890, orders: 118, payoutDue: 890, accent: "#e7ad8a", tags: ["Tableware", "Vases"],
      topProducts: [{ name: "Dinner Plate", price: 34 }, { name: "Bud Vase", price: 28 }, { name: "Serving Bowl", price: 76 }]
    },
    {
      id: "paper-and-grain", name: "Paper & Grain", owner: "Noor Haddad", category: "Stationery", handle: "paperandgrain.jovan.store",
      status: "onboarding", products: 14, sales: 3200, orders: 42, payoutDue: 410, accent: "#eadfe2", tags: ["Paper", "Desk"],
      topProducts: [{ name: "Weekly Planner", price: 32 }, { name: "Letterpress Cards", price: 18 }, { name: "Desk Pad", price: 44 }]
    },
    {
      id: "harbor-supply", name: "Harbor Supply Co.", owner: "Dana Cole", category: "Outdoor gear", handle: "harbor.jovan.store",
      status: "review", products: 31, sales: 0, orders: 0, payoutDue: 0, accent: "#dcece7", tags: ["Bags", "Apparel"],
      topProducts: [{ name: "Weekender Bag", price: 168 }, { name: "Utility Jacket", price: 210 }, { name: "Dry Bag", price: 54 }]
    },
    {
      id: "bloom-and-petal", name: "Bloom & Petal", owner: "Camille Ross", category: "Florals", handle: "bloomandpetal.jovan.store",
      status: "paused", products: 12, sales: 4120, orders: 73, payoutDue: 320, accent: "#f2dfd2", tags: ["Bouquets", "Plants"],
      topProducts: [{ name: "Seasonal Bouquet", price: 68 }, { name: "Potted Olive", price: 84 }, { name: "Dried Bundle", price: 36 }]
    },
    {
      id: "tidewater", name: "Tidewater", owner: "Owen Price", category: "Apparel", handle: "tidewater.jovan.store",
      status: "onboarding", products: 8, sales: 0, orders: 0, payoutDue: 0, accent: "#e5e1d9", tags: ["Knitwear", "Shirts"],
      topProducts: [{ name: "Fisherman Knit", price: 128 }, { name: "Oxford Shirt", price: 98 }, { name: "Linen Cap", price: 42 }]
    }
  ];

  // Demo USD-style seed figures become realistic Naira ledgers.
  const seedRate = 1000;
  transactions.forEach((tx) => {
    tx.amount = Math.round(Number(tx.amount) * seedRate);
  });

  const audienceSeed = {
    "aster-and-co": [1840, 12.4, 312],
    "northwind-goods": [2260, 8.1, 428],
    "selene-studio": [3120, 16.8, 506],
    "sunday-press": [1480, 6.2, 240],
    "coastal-studio": [940, 4.5, 141],
    "loam-and-clay": [1260, 9.1, 218],
    "paper-and-grain": [430, 2.1, 42],
    "harbor-supply": [0, 0, 0],
    "bloom-and-petal": [780, -1.2, 73],
    tidewater: [0, 0, 0]
  };
  vendors.forEach((vendor, index) => {
    vendor.sales = Math.round(Number(vendor.sales) * seedRate);
    vendor.payoutDue = Math.round(Number(vendor.payoutDue) * seedRate);
    vendor.topProducts = (vendor.topProducts || []).map((product) => ({ ...product, price: Math.round(Number(product.price) * seedRate) }));
    const audience = audienceSeed[vendor.id] || [Math.round(420 + index * 180), 3.2, index * 18];
    vendor.followers = audience[0];
    vendor.followGrowth = audience[1];
    vendor.wishlistSaves = audience[2];
    vendor.verified = index < 6;
  });

  const customers = [
    { id: "c1", name: "Amaka Eze", email: "amaka.eze@gmail.com", phone: "+234 803 555 0184", city: "Lagos", joinedAt: dateAt(142, 10, 20), verified: true, follows: ["aster-and-co", "selene-studio"], wishlist: ["Linen Throw", "Stoneware Vase", "Chain Bracelet"] },
    { id: "c2", name: "Tunde Balogun", email: "tunde.balogun@outlook.com", phone: "+234 806 442 9012", city: "Abuja", joinedAt: dateAt(96, 15, 5), verified: true, follows: ["northwind-goods", "sunday-press"], wishlist: ["Field Knife", "Camp Mug"] },
    { id: "c3", name: "Zainab Musa", email: "zainab.musa@gmail.com", phone: "+234 809 118 7340", city: "Kano", joinedAt: dateAt(210, 9, 42), verified: true, follows: ["selene-studio"], wishlist: ["Chain Bracelet"] },
    { id: "c4", name: "Chidi Okeke", email: "chidi.okeke@gmail.com", phone: "+234 813 907 2255", city: "Enugu", joinedAt: dateAt(58, 12, 11), verified: false, follows: ["sunday-press"], wishlist: ["Pour-over Kit"] },
    { id: "c5", name: "Funmi Adeyemi", email: "funmi.adeyemi@gmail.com", phone: "+234 802 661 4810", city: "Lagos", joinedAt: dateAt(33, 18, 26), verified: true, follows: ["coastal-studio"], wishlist: ["Coastline Print", "Oak Frame"] },
    { id: "c6", name: "David Okafor", email: "david.okafor@yahoo.com", phone: "+234 807 332 9081", city: "Port Harcourt", joinedAt: dateAt(184, 11, 8), verified: true, follows: ["loam-and-clay", "aster-and-co"], wishlist: ["Serving Bowl"] },
    { id: "c7", name: "Halima Bello", email: "halima.bello@gmail.com", phone: "+234 810 774 5562", city: "Kaduna", joinedAt: dateAt(67, 8, 54), verified: true, follows: ["paper-and-grain", "sunday-press"], wishlist: ["Desk Pad", "House Blend"] },
    { id: "c8", name: "Ifeanyi Nwosu", email: "ifeanyi.nwosu@gmail.com", phone: "+234 815 209 3388", city: "Onitsha", joinedAt: dateAt(121, 14, 17), verified: false, follows: ["tidewater"], wishlist: ["Fisherman Knit", "Oxford Shirt"] },
    { id: "c9", name: "Kemi Alabi", email: "kemi.alabi@gmail.com", phone: "+234 805 818 0923", city: "Ibadan", joinedAt: dateAt(251, 16, 45), verified: true, follows: ["aster-and-co"], wishlist: ["Linen Throw", "Hinoki Candle"] },
    { id: "c10", name: "Sade Williams", email: "sade.williams@gmail.com", phone: "+234 811 563 7410", city: "Lekki", joinedAt: dateAt(44, 19, 2), verified: true, follows: ["selene-studio"], wishlist: ["Chain Bracelet", "Drop Earrings"] },
    { id: "c11", name: "Nneka Obi", email: "nneka.obi@gmail.com", phone: "+234 808 904 1126", city: "Abuja", joinedAt: dateAt(19, 10, 32), verified: false, follows: ["bloom-and-petal"], wishlist: ["Seasonal Bouquet"] },
    { id: "c12", name: "Seyi Ajayi", email: "seyi.ajayi@gmail.com", phone: "+234 803 228 6767", city: "Lagos", joinedAt: dateAt(173, 13, 9), verified: true, follows: ["loam-and-clay"], wishlist: ["Dinner Plate", "Bud Vase"] }
  ];

  const catalog = [
    { id: "p-hinoki-candle", name: "Hinoki Candle", vendorId: "aster-and-co", vendor: "Aster & Co.", category: "Home & lifestyle", price: 38000, cost: 16500, sold30d: 86, stock: 42, returns: 2, checkedAt: dateAt(0, 8, 0) },
    { id: "p-linen-throw", name: "Linen Throw", vendorId: "aster-and-co", vendor: "Aster & Co.", category: "Home & lifestyle", price: 96000, cost: 82000, sold30d: 42, stock: 11, returns: 3, checkedAt: dateAt(0, 8, 0) },
    { id: "p-stoneware-vase", name: "Stoneware Vase", vendorId: "aster-and-co", vendor: "Aster & Co.", category: "Home & lifestyle", price: 64000, cost: 34000, sold30d: 31, stock: 28, returns: 1, checkedAt: dateAt(0, 8, 0) },
    { id: "p-trail-pack", name: "Trail Pack", vendorId: "northwind-goods", vendor: "Northwind Goods", category: "Outdoor & utility", price: 145000, cost: 88000, sold30d: 64, stock: 19, returns: 2, checkedAt: dateAt(0, 8, 0) },
    { id: "p-field-knife", name: "Field Knife", vendorId: "northwind-goods", vendor: "Northwind Goods", category: "Outdoor & utility", price: 72000, cost: 66000, sold30d: 51, stock: 33, returns: 4, checkedAt: dateAt(0, 8, 0) },
    { id: "p-camp-mug", name: "Camp Mug", vendorId: "northwind-goods", vendor: "Northwind Goods", category: "Outdoor & utility", price: 28000, cost: 12500, sold30d: 118, stock: 61, returns: 1, checkedAt: dateAt(0, 8, 0) },
    { id: "p-signet-ring", name: "Signet Ring", vendorId: "selene-studio", vendor: "Selene Studio", category: "Jewelry", price: 88000, cost: 38000, sold30d: 39, stock: 15, returns: 2, checkedAt: dateAt(0, 8, 0) },
    { id: "p-drop-earrings", name: "Drop Earrings", vendorId: "selene-studio", vendor: "Selene Studio", category: "Jewelry", price: 64000, cost: 25000, sold30d: 57, stock: 24, returns: 1, checkedAt: dateAt(0, 8, 0) },
    { id: "p-chain-bracelet", name: "Chain Bracelet", vendorId: "selene-studio", vendor: "Selene Studio", category: "Jewelry", price: 120000, cost: 62000, sold30d: 22, stock: 8, returns: 0, checkedAt: dateAt(0, 8, 0) },
    { id: "p-house-blend", name: "House Blend", vendorId: "sunday-press", vendor: "Sunday Press", category: "Coffee & pantry", price: 22000, cost: 9800, sold30d: 140, stock: 74, returns: 2, checkedAt: dateAt(0, 8, 0) },
    { id: "p-pour-over-kit", name: "Pour-over Kit", vendorId: "sunday-press", vendor: "Sunday Press", category: "Coffee & pantry", price: 48000, cost: 26000, sold30d: 46, stock: 22, returns: 1, checkedAt: dateAt(0, 8, 0) },
    { id: "p-coastline-print", name: "Coastline Print", vendorId: "coastal-studio", vendor: "Coastal Studio", category: "Art & prints", price: 55000, cost: 22000, sold30d: 43, stock: 37, returns: 0, checkedAt: dateAt(0, 8, 0) },
    { id: "p-dinner-plate", name: "Dinner Plate", vendorId: "loam-and-clay", vendor: "Loam & Clay", category: "Ceramics", price: 34000, cost: 17000, sold30d: 62, stock: 45, returns: 2, checkedAt: dateAt(0, 8, 0) },
    { id: "p-serving-bowl", name: "Serving Bowl", vendorId: "loam-and-clay", vendor: "Loam & Clay", category: "Ceramics", price: 76000, cost: 36000, sold30d: 28, stock: 13, returns: 1, checkedAt: dateAt(0, 8, 0) },
    { id: "p-weekly-planner", name: "Weekly Planner", vendorId: "paper-and-grain", vendor: "Paper & Grain", category: "Stationery", price: 32000, cost: 12000, sold30d: 29, stock: 56, returns: 0, checkedAt: dateAt(0, 8, 0) },
    { id: "p-fisherman-knit", name: "Fisherman Knit", vendorId: "tidewater", vendor: "Tidewater", category: "Apparel", price: 128000, cost: 108000, sold30d: 9, stock: 6, returns: 2, checkedAt: dateAt(0, 8, 0) },
    { id: "p-seasonal-bouquet", name: "Seasonal Bouquet", vendorId: "bloom-and-petal", vendor: "Bloom & Petal", category: "Florals", price: 68000, cost: 31000, sold30d: 17, stock: 9, returns: 0, checkedAt: dateAt(0, 8, 0) },
    { id: "p-oak-frame", name: "Oak Frame", vendorId: "coastal-studio", vendor: "Coastal Studio", category: "Art & prints", price: 42000, cost: 19000, sold30d: 33, stock: 27, returns: 1, checkedAt: dateAt(0, 8, 0) }
  ];

  const payments = [
    { id: "PS-8F2K91", reference: "JOV-8F2K91", customerId: "c1", customer: "Amaka Eze", email: "amaka.eze@gmail.com", vendorId: "aster-and-co", storefront: "Aster & Co.", items: [{ name: "Hinoki Candle", qty: 2, price: 38000 }, { name: "Stoneware Vase", qty: 1, price: 64000 }], amount: 140000, channel: "Card", status: "success", paidAt: dateAt(0, 14, 32), orderId: "ORD-3052" },
    { id: "PS-7Q4M20", reference: "JOV-7Q4M20", customerId: "c2", customer: "Tunde Balogun", email: "tunde.balogun@outlook.com", vendorId: "northwind-goods", storefront: "Northwind Goods", items: [{ name: "Trail Pack", qty: 1, price: 145000 }, { name: "Camp Mug", qty: 1, price: 28000 }], amount: 173000, channel: "Bank transfer", status: "success", paidAt: dateAt(0, 12, 8), orderId: "ORD-3051" },
    { id: "PS-3L9T77", reference: "JOV-3L9T77", customerId: "c3", customer: "Zainab Musa", email: "zainab.musa@gmail.com", vendorId: "selene-studio", storefront: "Selene Studio", items: [{ name: "Signet Ring", qty: 1, price: 88000 }, { name: "Drop Earrings", qty: 1, price: 64000 }], amount: 152000, channel: "Bank transfer", status: "pending", paidAt: dateAt(0, 10, 41), orderId: null },
    { id: "PS-6R1C08", reference: "JOV-6R1C08", customerId: "c4", customer: "Chidi Okeke", email: "chidi.okeke@gmail.com", vendorId: "sunday-press", storefront: "Sunday Press", items: [{ name: "House Blend", qty: 3, price: 22000 }, { name: "Pour-over Kit", qty: 1, price: 48000 }], amount: 114000, channel: "Card", status: "success", paidAt: dateAt(1, 18, 22), orderId: "ORD-3050" },
    { id: "PS-2B7X44", reference: "JOV-2B7X44", customerId: "c5", customer: "Funmi Adeyemi", email: "funmi.adeyemi@gmail.com", vendorId: "coastal-studio", storefront: "Coastal Studio", items: [{ name: "Coastline Print", qty: 1, price: 55000 }, { name: "Oak Frame", qty: 1, price: 42000 }], amount: 97000, channel: "Card", status: "failed", paidAt: dateAt(1, 16, 5), orderId: null },
    { id: "PS-9D5N63", reference: "JOV-9D5N63", customerId: "c6", customer: "David Okafor", email: "david.okafor@yahoo.com", vendorId: "loam-and-clay", storefront: "Loam & Clay", items: [{ name: "Dinner Plate", qty: 4, price: 34000 }], amount: 136000, channel: "USSD", status: "success", paidAt: dateAt(1, 11, 14), orderId: "ORD-3049" },
    { id: "PS-4H8A12", reference: "JOV-4H8A12", customerId: "c7", customer: "Halima Bello", email: "halima.bello@gmail.com", vendorId: "paper-and-grain", storefront: "Paper & Grain", items: [{ name: "Weekly Planner", qty: 2, price: 32000 }, { name: "Letterpress Cards", qty: 1, price: 18000 }], amount: 82000, channel: "Card", status: "success", paidAt: dateAt(2, 15, 48), orderId: "ORD-3048" },
    { id: "PS-1V6E39", reference: "JOV-1V6E39", customerId: "c8", customer: "Ifeanyi Nwosu", email: "ifeanyi.nwosu@gmail.com", vendorId: "tidewater", storefront: "Tidewater", items: [{ name: "Fisherman Knit", qty: 1, price: 128000 }], amount: 128000, channel: "Card", status: "abandoned", paidAt: dateAt(2, 9, 26), orderId: null },
    { id: "PS-5K3P86", reference: "JOV-5K3P86", customerId: "c9", customer: "Kemi Alabi", email: "kemi.alabi@gmail.com", vendorId: "aster-and-co", storefront: "Aster & Co.", items: [{ name: "Linen Throw", qty: 1, price: 96000 }, { name: "Hinoki Candle", qty: 1, price: 38000 }], amount: 134000, channel: "Card", status: "success", paidAt: dateAt(3, 17, 10), orderId: "ORD-3047" },
    { id: "PS-0C9S25", reference: "JOV-0C9S25", customerId: "c10", customer: "Sade Williams", email: "sade.williams@gmail.com", vendorId: "selene-studio", storefront: "Selene Studio", items: [{ name: "Chain Bracelet", qty: 1, price: 120000 }, { name: "Signet Ring", qty: 1, price: 88000 }], amount: 208000, channel: "Bank transfer", status: "success", paidAt: dateAt(4, 13, 37), orderId: "ORD-3046" },
    { id: "PS-8T2L70", reference: "JOV-8T2L70", customerId: "c11", customer: "Nneka Obi", email: "nneka.obi@gmail.com", vendorId: "bloom-and-petal", storefront: "Bloom & Petal", items: [{ name: "Seasonal Bouquet", qty: 1, price: 68000 }], amount: 68000, channel: "Bank transfer", status: "pending", paidAt: dateAt(5, 10, 2), orderId: null },
    { id: "PS-6W4B18", reference: "JOV-6W4B18", customerId: "c12", customer: "Seyi Ajayi", email: "seyi.ajayi@gmail.com", vendorId: "loam-and-clay", storefront: "Loam & Clay", items: [{ name: "Serving Bowl", qty: 2, price: 76000 }], amount: 152000, channel: "Card", status: "success", paidAt: dateAt(6, 19, 45), orderId: "ORD-3045" },
    { id: "PS-4M2J19", reference: "JOV-4M2J19", customerId: "c1", customer: "Amaka Eze", email: "amaka.eze@gmail.com", vendorId: "aster-and-co", storefront: "Aster & Co.", items: [{ name: "Hinoki Candle", qty: 1, price: 38000 }], amount: 38000, channel: "Card", status: "success", paidAt: dateAt(11, 12, 10), orderId: "ORD-3043" },
    { id: "PS-6P8D31", reference: "JOV-6P8D31", customerId: "c10", customer: "Sade Williams", email: "sade.williams@gmail.com", vendorId: "selene-studio", storefront: "Selene Studio", items: [{ name: "Signet Ring", qty: 1, price: 88000 }], amount: 88000, channel: "USSD", status: "success", paidAt: dateAt(14, 16, 25), orderId: "ORD-3042" },
    { id: "PS-2N5Q84", reference: "JOV-2N5Q84", customerId: "c2", customer: "Tunde Balogun", email: "tunde.balogun@outlook.com", vendorId: "northwind-goods", storefront: "Northwind Goods", items: [{ name: "Camp Mug", qty: 2, price: 28000 }], amount: 56000, channel: "Bank transfer", status: "success", paidAt: dateAt(20, 9, 5), orderId: "ORD-3041" }
  ];
  payments.forEach((payment) => {
    payment.fee = paystackFee(payment.amount);
    payment.net = payment.amount - payment.fee;
    payment.settledAt = payment.status === "success" ? dateAt(0, 17, 0) : null;
  });

  const orders = [
    { id: "ORD-3052", paymentId: "PS-8F2K91", customerId: "c1", customer: "Amaka Eze", vendorId: "aster-and-co", vendor: "Aster & Co.", items: "Hinoki Candle ×2, Stoneware Vase", amount: 140000, placedAt: dateAt(0, 14, 32), status: "processing", address: "14 Bourdillon Road, Ikoyi", city: "Lagos", courier: "JOVAN Rider", tracking: "JVR-4412", eta: "Today, 6:00 PM" },
    { id: "ORD-3051", paymentId: "PS-7Q4M20", customerId: "c2", customer: "Tunde Balogun", vendorId: "northwind-goods", vendor: "Northwind Goods", items: "Trail Pack, Camp Mug", amount: 173000, placedAt: dateAt(0, 12, 8), status: "packed", address: "7 Ademola Adetokunbo Crescent", city: "Abuja", courier: "GIG Logistics", tracking: "GIG-99120", eta: "Tomorrow, 12:00 PM" },
    { id: "ORD-3050", paymentId: "PS-6R1C08", customerId: "c4", customer: "Chidi Okeke", vendorId: "sunday-press", vendor: "Sunday Press", items: "House Blend ×3, Pour-over Kit", amount: 114000, placedAt: dateAt(1, 18, 22), status: "shipped", address: "22 Ogui Road", city: "Enugu", courier: "DHL Nigeria", tracking: "DHL-77102", eta: "Tomorrow, 3:00 PM" },
    { id: "ORD-3049", paymentId: "PS-9D5N63", customerId: "c6", customer: "David Okafor", vendorId: "loam-and-clay", vendor: "Loam & Clay", items: "Dinner Plate ×4", amount: 136000, placedAt: dateAt(1, 11, 14), status: "delivered", address: "5 Peter Odili Road", city: "Port Harcourt", courier: "JOVAN Rider", tracking: "JVR-4398", eta: "Delivered yesterday" },
    { id: "ORD-3048", paymentId: "PS-4H8A12", customerId: "c7", customer: "Halima Bello", vendorId: "paper-and-grain", vendor: "Paper & Grain", items: "Weekly Planner ×2, Letterpress Cards", amount: 82000, placedAt: dateAt(2, 15, 48), status: "processing", address: "18 Ahmadu Bello Way", city: "Kaduna", courier: "GIG Logistics", tracking: "GIG-99084", eta: "Friday" },
    { id: "ORD-3047", paymentId: "PS-5K3P86", customerId: "c9", customer: "Kemi Alabi", vendorId: "aster-and-co", vendor: "Aster & Co.", items: "Linen Throw, Hinoki Candle", amount: 134000, placedAt: dateAt(3, 17, 10), status: "delivered", address: "9 Awolowo Avenue, Bodija", city: "Ibadan", courier: "JOVAN Rider", tracking: "JVR-4376", eta: "Delivered 2 days ago" },
    { id: "ORD-3046", paymentId: "PS-0C9S25", customerId: "c10", customer: "Sade Williams", vendorId: "selene-studio", vendor: "Selene Studio", items: "Chain Bracelet, Signet Ring", amount: 208000, placedAt: dateAt(4, 13, 37), status: "packed", address: "3 Admiralty Way, Lekki Phase 1", city: "Lekki", courier: "GIG Logistics", tracking: "GIG-99011", eta: "Tomorrow, 10:00 AM" },
    { id: "ORD-3045", paymentId: "PS-6W4B18", customerId: "c12", customer: "Seyi Ajayi", vendorId: "loam-and-clay", vendor: "Loam & Clay", items: "Serving Bowl ×2", amount: 152000, placedAt: dateAt(6, 19, 45), status: "delivered", address: "11 Bode Thomas Street, Surulere", city: "Lagos", courier: "JOVAN Rider", tracking: "JVR-4339", eta: "Delivered 4 days ago" },
    { id: "ORD-3044", paymentId: null, customerId: "c8", customer: "Ifeanyi Nwosu", vendorId: "tidewater", vendor: "Tidewater", items: "Fisherman Knit", amount: 128000, placedAt: dateAt(2, 9, 26), status: "cancelled", address: "8 Awka Road", city: "Onitsha", courier: "—", tracking: "—", eta: "Order cancelled" },
    { id: "ORD-3043", paymentId: "PS-4M2J19", customerId: "c1", customer: "Amaka Eze", vendorId: "aster-and-co", vendor: "Aster & Co.", items: "Hinoki Candle", amount: 38000, placedAt: dateAt(11, 12, 10), status: "delivered", address: "14 Bourdillon Road, Ikoyi", city: "Lagos", courier: "JOVAN Rider", tracking: "JVR-4288", eta: "Delivered last week" },
    { id: "ORD-3042", paymentId: "PS-6P8D31", customerId: "c10", customer: "Sade Williams", vendorId: "selene-studio", vendor: "Selene Studio", items: "Signet Ring", amount: 88000, placedAt: dateAt(14, 16, 25), status: "delivered", address: "3 Admiralty Way, Lekki Phase 1", city: "Lekki", courier: "GIG Logistics", tracking: "GIG-98864", eta: "Delivered last week" },
    { id: "ORD-3041", paymentId: "PS-2N5Q84", customerId: "c2", customer: "Tunde Balogun", vendorId: "northwind-goods", vendor: "Northwind Goods", items: "Camp Mug ×2", amount: 56000, placedAt: dateAt(20, 9, 5), status: "delivered", address: "7 Ademola Adetokunbo Crescent", city: "Abuja", courier: "GIG Logistics", tracking: "GIG-98671", eta: "Delivered 3 weeks ago" }
  ];

  const enquiries = [
    { id: "ENQ-118", customer: "Tunde Balogun", vendor: "Aster & Co.", subject: "Wholesale order for 40 candles", message: "Do you offer trade pricing for a hotel lobby order? We would need 40 Hinoki Candles delivered to Abuja.", status: "open", createdAt: dateAt(0, 11, 42) },
    { id: "ENQ-117", customer: "Kemi Alabi", vendor: "Aster & Co.", subject: "When will the linen throw restock?", message: "I have had the linen throw in my wishlist for two weeks. Any idea when the sand colour returns?", status: "replied", createdAt: dateAt(1, 15, 20) },
    { id: "ENQ-116", customer: "Zainab Musa", vendor: "Selene Studio.", subject: "Custom ring size", message: "Could the signet ring be made in a size 9? I would like it engraved too.", status: "open", createdAt: dateAt(2, 9, 8) },
    { id: "ENQ-115", customer: "Halima Bello", vendor: "Sunday Press", subject: "Delivery to Kaduna", message: "How long does delivery to Kaduna take for the pour-over kit?", status: "resolved", createdAt: dateAt(3, 13, 55) }
  ];

  const transfers = [
    { id: "TRF-9021", vendorId: "aster-and-co", vendor: "Aster & Co.", amount: 2840000, requestedAt: dateAt(0, 11, 20), status: "review", bankName: "Guaranty Trust Bank", accountName: "June Park", accountNumber: "0123456789", reference: "JOV-PAY-9021", note: "Weekly payout · 48 orders" },
    { id: "TRF-9020", vendorId: "northwind-goods", vendor: "Northwind Goods", amount: 3120000, requestedAt: dateAt(0, 9, 15), status: "pending", bankName: "Access Bank", accountName: "Theo Marsh", accountNumber: "0234567891", reference: "JOV-PAY-9020", note: "Weekly payout · 61 orders" },
    { id: "TRF-9019", vendorId: "selene-studio", vendor: "Selene Studio", amount: 1980000, requestedAt: dateAt(1, 16, 40), status: "ready", bankName: "Zenith Bank", accountName: "Mina Okafor", accountNumber: "1045789236", reference: "JOV-PAY-9019", note: "Jewelry batch · 34 orders" },
    { id: "TRF-9018", vendorId: "sunday-press", vendor: "Sunday Press", amount: 1450000, requestedAt: dateAt(2, 10, 5), status: "paid", bankName: "Kuda Bank", accountName: "Elena Ruiz", accountNumber: "2014567830", reference: "JOV-PAY-9018", note: "Coffee restock settlement", paidAt: dateAt(1, 14, 12) },
    { id: "TRF-9017", vendorId: "loam-and-clay", vendor: "Loam & Clay", amount: 890000, requestedAt: dateAt(1, 12, 30), status: "review", bankName: "United Bank for Africa", accountName: "Arjun Mehta", accountNumber: "2098765412", reference: "JOV-PAY-9017", note: "Ceramics weekly payout" }
  ];

  const promotions = [
    { id: "promo-golden-hour", title: "Golden Hour", code: "GOLDEN15", discount: 15, scope: "Marketplace", vendor: "All storefronts", startsAt: dateAt(1, 8, 0), endsAt: dateAt(-5, 23, 59), status: "live", public: true, redemptions: 128, revenue: 3480000, channel: "JOVAN website + in-app" },
    { id: "promo-first-pour", title: "First Pour", code: "FIRSTPOUR", discount: 10, scope: "Storefront", vendor: "Sunday Press", startsAt: dateAt(4, 8, 0), endsAt: dateAt(-9, 23, 59), status: "live", public: true, redemptions: 46, revenue: 1012000, channel: "JOVAN website" },
    { id: "promo-new-season", title: "New Season Edit", code: "NEWSEASON", discount: 20, scope: "Storefront", vendor: "Aster & Co.", startsAt: dateAt(-2, 9, 0), endsAt: dateAt(-16, 23, 59), status: "scheduled", public: false, redemptions: 0, revenue: 0, channel: "JOVAN website" },
    { id: "promo-weekend-find", title: "Weekend Find", code: "FIND12", discount: 12, scope: "Marketplace", vendor: "All storefronts", startsAt: dateAt(-6, 9, 0), endsAt: dateAt(-8, 23, 59), status: "draft", public: false, redemptions: 0, revenue: 0, channel: "JOVAN website" }
  ];

  const broadcasts = [
    { id: "BC-204", title: "December drop is live", message: "The JOVAN December edit is live. Discover new ceramics, candles and small-batch coffee from independent vendors.", audience: "All customers", channel: "Email + in-app", status: "sent", recipients: 2840, opens: 1964, sentAt: dateAt(0, 9, 0) },
    { id: "BC-203", title: "Aster & Co. restock", message: "The linen throws are back in three new colours. Your wishlist favourites are ready before they sell out again.", audience: "Aster & Co. followers", channel: "In-app", status: "scheduled", recipients: 1840, opens: 0, scheduledFor: dateAt(-1, 10, 0) },
    { id: "BC-202", title: "Complete your wishlist", message: "The pieces you saved are still waiting. Use GOLDEN15 for 15% off before Sunday.", audience: "Wishlist savers", channel: "Email", status: "draft", recipients: 642, opens: 0, scheduledFor: null }
  ];

  const reviews = [
    { id: "RV-501", customer: "Amaka Eze", product: "Hinoki Candle", vendor: "Aster & Co.", rating: 5, text: "The scent is quiet but lingers for hours. The packaging felt like a gift to myself.", createdAt: dateAt(0, 13, 12), status: "published", reply: "Thank you, Amaka. That means a lot to our small studio. — June" },
    { id: "RV-500", customer: "Tunde Balogun", product: "Trail Pack", vendor: "Northwind Goods", rating: 4, text: "Took it on a two-day hike. Comfortable straps and the compartments make sense.", createdAt: dateAt(1, 16, 45), status: "published", reply: "" },
    { id: "RV-499", customer: "Zainab Musa", product: "Signet Ring", vendor: "Selene Studio", rating: 5, text: "Beautiful weight and the engraving is so crisp. It arrived faster than expected.", createdAt: dateAt(2, 10, 20), status: "pending", reply: "" },
    { id: "RV-498", customer: "Chidi Okeke", product: "House Blend", vendor: "Sunday Press", rating: 3, text: "Lovely flavour, but the bag arrived a little dented. Coffee itself is excellent.", createdAt: dateAt(3, 9, 30), status: "published", reply: "We are sorry about the bag, Chidi. A fresh bag is on its way to you. — Sunday Press" },
    { id: "RV-497", customer: "Funmi Adeyemi", product: "Coastline Print", vendor: "Coastal Studio", rating: 5, text: "The colours are even better in person. Framed it the same afternoon.", createdAt: dateAt(4, 18, 5), status: "published", reply: "" },
    { id: "RV-496", customer: "Ifeanyi Nwosu", product: "Fisherman Knit", vendor: "Tidewater", rating: 2, text: "The knit is lovely but runs much smaller than the size guide suggested.", createdAt: dateAt(5, 12, 40), status: "pending", reply: "" }
  ];

  const aiDrafts = [
    { id: "AI-21", store: "Clay & Current", owner: "Adaeze Nwosu", prompt: "A calm Lagos ceramics studio with earthy tableware, made for slow Sunday meals.", category: "Ceramics", status: "monitoring", completeness: 86, products: 14, createdAt: dateAt(0, 8, 15), note: "Product photography and bank details still pending." },
    { id: "AI-20", store: "Second Story", owner: "Bola Martins", prompt: "Vintage homeware and collected objects, warm tones, editorial shopfront.", category: "Home & lifestyle", status: "needs-review", completeness: 92, products: 22, createdAt: dateAt(1, 14, 45), note: "Catalog is complete. Waiting for JOVAN verification." },
    { id: "AI-19", store: "Ember Lane", owner: "Tola Ade", prompt: "Hand-poured candles for quiet evenings, minimal typography and a warm paper palette.", category: "Home & lifestyle", status: "approved", completeness: 100, products: 11, createdAt: dateAt(3, 11, 10), note: "Verified and cleared for the marketplace." },
    { id: "AI-18", store: "Morning Ritual", owner: "Efe Okoro", prompt: "Small-batch Nigerian coffee, honest sourcing stories and a bright morning storefront.", category: "Coffee & pantry", status: "monitoring", completeness: 71, products: 6, createdAt: dateAt(2, 9, 35), note: "Needs at least 10 products before review." }
  ];

  const productChecks = [
    { id: "CHK-301", checkedAt: dateAt(0, 8, 0), checkedBy: "Automated check", products: catalog.length, alerts: 3, note: "Field Knife, Linen Throw and Fisherman Knit are below the 15% margin floor." },
    { id: "CHK-300", checkedAt: dateAt(1, 8, 0), checkedBy: "Automated check", products: catalog.length, alerts: 2, note: "Two thin-margin products flagged for review." },
    { id: "CHK-299", checkedAt: dateAt(2, 8, 0), checkedBy: "Maya Chen", products: catalog.length, alerts: 1, note: "Field Knife cost increased by 8%." }
  ];

  return {
    transactions,
    vendors,
    team,
    customers,
    catalog,
    payments,
    orders,
    enquiries,
    transfers,
    promotions,
    broadcasts,
    reviews,
    aiDrafts,
    productChecks,
    paystack: {
      connected: true,
      mode: "Test mode",
      business: "JOVAN Commerce Ltd",
      publicKey: "pk_test_jovan_••••6f2a",
      webhookUrl: "https://api.jovanon.vercel.app/webhooks/paystack",
      lastSyncAt: dateAt(0, 15, 5),
      lastEvent: "charge.success · PS-8F2K91"
    },
    profile: {
      name: "Maya Chen",
      email: "maya@jovan.co",
      phone: "+234 803 555 0184",
      role: "Marketplace lead",
      business: "JOVAN Commerce Ltd",
      address: "12 Bourdillon Road, Ikoyi, Lagos",
      bio: "Vendor success and marketplace operations at JOVAN."
    },
    payoutAccount: {
      bankName: "Providus Bank",
      accountName: "JOVAN Commerce Ltd",
      accountNumber: "3012456789",
      verified: true,
      updatedAt: dateAt(26, 12, 0),
      settlement: "Next-day settlement"
    },
    security: {
      twoFactor: true,
      loginAlerts: true,
      payoutApproval: true,
      lastPasswordChangeAt: dateAt(34, 16, 20),
      sessions: [
        { id: "sess-1", device: "Chrome on macOS", location: "Lagos, Nigeria", lastActive: new Date().toISOString(), current: true },
        { id: "sess-2", device: "Safari on iPhone", location: "Lagos, Nigeria", lastActive: dateAt(0, 8, 12), current: false },
        { id: "sess-3", device: "Chrome on Windows", location: "Abuja, Nigeria", lastActive: dateAt(2, 19, 4), current: false }
      ]
    },
    money: {
      availableBalance: 92480200,
      monthlyBudget: 35000000,
      approvalThreshold: 500000,
      categorySpend: {
        Payroll: 8850000,
        Platform: 6240000,
        Travel: 3420000,
        "Vendor success": 2760000,
        Marketing: 1940000,
        Office: 1650000,
        Meals: 0,
        Equipment: 0
      },
      categoryBudgets: {
        Payroll: 10000000,
        Platform: 8000000,
        Travel: 5000000,
        "Vendor success": 4000000,
        Marketing: 3000000,
        Office: 2500000,
        Meals: 1000000,
        Equipment: 1500000
      }
    },
    rules: [
      { id: "over-threshold", title: "Second approval over " + formatCurrency(500000), description: "Purchases above your approval threshold need a second set of eyes.", enabled: true },
      { id: "receipts", title: "Require receipts", description: "Ask teammates for a receipt on every card purchase.", enabled: true },
      { id: "new-vendors", title: "Review new sellers", description: "Hold every new vendor storefront for a quick review before it goes live.", enabled: true },
      { id: "duplicates", title: "Duplicate charge alerts", description: "Catch identical charges within a 48-hour window.", enabled: false }
    ],
    cards: [
      { id: "design-team", name: "Storefront team", last4: "4821", holder: "Maya Chen", limit: 5000000, spent: 1840000, frozen: false }
    ]
  };
}

/* ---------- state & persistence ---------- */

function readStoredSession() {
  try {
    const tabSession = window.sessionStorage.getItem(STORAGE_KEYS.sessionTab);
    if (tabSession) return JSON.parse(tabSession);
    const saved = window.localStorage.getItem(STORAGE_KEYS.session);
    return saved ? JSON.parse(saved) : null;
  } catch (error) {
    return null;
  }
}

function mergeWorkspaceData(saved, defaults) {
  if (!saved || typeof saved !== "object") return defaults;
  const money = saved.money && typeof saved.money === "object" ? saved.money : {};
  const listOr = (value, fallback, requireLength = false) => Array.isArray(value) && (!requireLength || value.length) ? value : fallback;
  return {
    transactions: listOr(saved.transactions, defaults.transactions),
    vendors: listOr(saved.vendors, defaults.vendors, true),
    team: listOr(saved.team, defaults.team, true),
    customers: listOr(saved.customers, defaults.customers),
    catalog: listOr(saved.catalog, defaults.catalog),
    payments: listOr(saved.payments, defaults.payments),
    orders: listOr(saved.orders, defaults.orders),
    enquiries: listOr(saved.enquiries, defaults.enquiries),
    transfers: listOr(saved.transfers, defaults.transfers),
    promotions: listOr(saved.promotions, defaults.promotions),
    broadcasts: listOr(saved.broadcasts, defaults.broadcasts),
    reviews: listOr(saved.reviews, defaults.reviews),
    aiDrafts: listOr(saved.aiDrafts, defaults.aiDrafts),
    productChecks: listOr(saved.productChecks, defaults.productChecks),
    paystack: { ...defaults.paystack, ...(saved.paystack || {}) },
    profile: { ...defaults.profile, ...(saved.profile || {}) },
    payoutAccount: { ...defaults.payoutAccount, ...(saved.payoutAccount || {}) },
    security: {
      ...defaults.security,
      ...(saved.security || {}),
      sessions: listOr(saved.security && saved.security.sessions, defaults.security.sessions)
    },
    rules: listOr(saved.rules, defaults.rules),
    cards: listOr(saved.cards, defaults.cards),
    money: {
      ...defaults.money,
      ...money,
      categorySpend: { ...defaults.money.categorySpend, ...(money.categorySpend || {}) },
      categoryBudgets: { ...defaults.money.categoryBudgets, ...(money.categoryBudgets || {}) }
    }
  };
}

function loadWorkspaceData() {
  const defaults = createSeedData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.data);
    if (!raw) return defaults;
    return mergeWorkspaceData(JSON.parse(raw), defaults);
  } catch (error) {
    return defaults;
  }
}

function persistWorkspaceData() {
  try {
    const payload = {
      transactions: appState.transactions,
      vendors: appState.vendors,
      team: appState.team,
      customers: appState.customers,
      catalog: appState.catalog,
      payments: appState.payments,
      orders: appState.orders,
      enquiries: appState.enquiries,
      transfers: appState.transfers,
      promotions: appState.promotions,
      broadcasts: appState.broadcasts,
      reviews: appState.reviews,
      aiDrafts: appState.aiDrafts,
      productChecks: appState.productChecks,
      paystack: appState.paystack,
      profile: appState.profile,
      payoutAccount: appState.payoutAccount,
      security: appState.security,
      money: appState.money,
      rules: appState.rules,
      cards: appState.cards
    };
    window.localStorage.setItem(STORAGE_KEYS.data, JSON.stringify(payload));
  } catch (error) {
    /* The demo still works in memory when storage is unavailable. */
  }
}

function persistSession(session, remember) {
  try {
    if (remember) {
      window.localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(session));
      window.sessionStorage.removeItem(STORAGE_KEYS.sessionTab);
    } else {
      window.sessionStorage.setItem(STORAGE_KEYS.sessionTab, JSON.stringify(session));
      window.localStorage.removeItem(STORAGE_KEYS.session);
    }
  } catch (error) {
    /* no-op */
  }
}

function removeStoredSession() {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.session);
    window.sessionStorage.removeItem(STORAGE_KEYS.sessionTab);
  } catch (error) {
    /* no-op */
  }
}

const seededWorkspace = loadWorkspaceData();
const appState = {
  ...seededWorkspace,
  session: readStoredSession()
};

const uiState = {
  cashflowRange: "30D",
  analyticsRange: "30D",
  txSearch: "",
  txStatus: "all",
  txCategory: "all",
  vendorFilter: "all",
  teamFilter: "all",
  commerceTab: "payments",
  paymentFilter: "all",
  customerSearch: "",
  orderFilter: "all",
  productFilter: "all",
  marketingTab: "promotions",
  searchQuery: "",
  modal: null,
  notificationsOpen: false
};

/* ---------- derived data ---------- */

function sortedTransactions(list = appState.transactions) {
  return [...list].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function pendingTransactions() {
  return sortedTransactions().filter((tx) => tx.status === "pending");
}

function approvedTransactions() {
  return sortedTransactions().filter((tx) => tx.status === "approved");
}

function declinedTransactions() {
  return sortedTransactions().filter((tx) => tx.status === "declined");
}

function monthlySpent() {
  return Object.values(appState.money.categorySpend).reduce((sum, value) => sum + (Number(value) || 0), 0);
}

function pendingTotal() {
  return pendingTransactions().reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
}

function checkedInTeam() {
  return appState.team.filter((member) => member.status !== "out");
}

function onSiteTeam() {
  return checkedInTeam().filter((member) => member.location !== "Remote");
}

function remoteTeam() {
  return checkedInTeam().filter((member) => member.location === "Remote");
}

function getMemberByName(name) {
  return appState.team.find((member) => member.name.toLowerCase() === String(name || "").toLowerCase());
}

function largestCategory() {
  return CATEGORY_ORDER
    .map((name) => ({ name, amount: Number(appState.money.categorySpend[name] || 0) }))
    .sort((a, b) => b.amount - a.amount)[0] || { name: "General", amount: 0 };
}

function filteredTransactions() {
  const query = uiState.txSearch.trim().toLowerCase();
  return sortedTransactions().filter((tx) => {
    const matchesQuery = !query || [tx.merchant, tx.requester, tx.category, tx.id]
      .join(" ")
      .toLowerCase()
      .includes(query);
    const matchesStatus = uiState.txStatus === "all" || tx.status === uiState.txStatus;
    const matchesCategory = uiState.txCategory === "all" || tx.category === uiState.txCategory;
    return matchesQuery && matchesStatus && matchesCategory;
  });
}

function filteredTeam() {
  if (uiState.teamFilter === "checked-in") return appState.team.filter((member) => member.status !== "out");
  if (uiState.teamFilter === "away") return appState.team.filter((member) => member.status === "out");
  return appState.team;
}

function liveVendors() {
  return appState.vendors.filter((vendor) => vendor.status === "live");
}

function filteredVendors() {
  if (uiState.vendorFilter === "live") return liveVendors();
  if (uiState.vendorFilter === "setup") return appState.vendors.filter((vendor) => vendor.status === "onboarding" || vendor.status === "review");
  if (uiState.vendorFilter === "paused") return appState.vendors.filter((vendor) => vendor.status === "paused");
  return appState.vendors;
}

function vendorProductTotal() {
  return appState.vendors.reduce((sum, vendor) => sum + Number(vendor.products || 0), 0);
}

function liveVendorProductTotal() {
  return liveVendors().reduce((sum, vendor) => sum + Number(vendor.products || 0), 0);
}

function vendorSalesTotal() {
  return appState.vendors.reduce((sum, vendor) => sum + Number(vendor.sales || 0), 0);
}

function payoutsDueTotal() {
  return appState.vendors.reduce((sum, vendor) => sum + Number(vendor.payoutDue || 0), 0);
}

function vendorById(id) {
  return appState.vendors.find((vendor) => vendor.id === id);
}

function makeTransactionId() {
  let candidate = "";
  do {
    candidate = "TXN-" + Math.floor(3000 + Math.random() * 6999);
  } while (appState.transactions.some((tx) => tx.id === candidate));
  return candidate;
}

function currentCompany() {
  return (appState.session && appState.session.business) || "JOVAN";
}

function currentUserName() {
  return (appState.session && appState.session.name) || "Maya Chen";
}

/* ---------- commerce, product and payout helpers ---------- */

function byNewest(field) {
  return (a, b) => new Date(b[field] || 0) - new Date(a[field] || 0);
}

function formatDateTime(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-NG", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function sortedPayments() {
  return [...appState.payments].sort(byNewest("paidAt"));
}

function successfulPayments() {
  return sortedPayments().filter((payment) => payment.status === "success");
}

function paymentVolume() {
  return successfulPayments().reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
}

function paymentNetVolume() {
  return successfulPayments().reduce((sum, payment) => sum + Number(payment.net || 0), 0);
}

function paymentFeeTotal() {
  return successfulPayments().reduce((sum, payment) => sum + Number(payment.fee || 0), 0);
}

function paymentStatusInfo(status) {
  if (status === "success") return { label: "Paid", className: "approved" };
  if (status === "pending") return { label: "Pending", className: "pending" };
  if (status === "failed") return { label: "Failed", className: "declined" };
  if (status === "abandoned") return { label: "Abandoned", className: "off" };
  return { label: titleCase(status), className: "off" };
}

function paymentsByStatus(status) {
  if (status === "all") return sortedPayments();
  return sortedPayments().filter((payment) => payment.status === status);
}

function customerById(id) {
  return appState.customers.find((customer) => customer.id === id);
}

function customerPurchases(customerId) {
  return successfulPayments().filter((payment) => payment.customerId === customerId);
}

function customerSpend(customerId) {
  return customerPurchases(customerId).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
}

function customerOrderCount(customerId) {
  return appState.orders.filter((order) => order.customerId === customerId && order.status !== "cancelled").length;
}

function customerLastActivity(customerId) {
  const payments = customerPurchases(customerId);
  return payments[0] ? payments[0].paidAt : null;
}

function repeatCustomers() {
  return appState.customers.filter((customer) => customerPurchases(customer.id).length > 1);
}

function filteredCustomers() {
  const query = uiState.customerSearch.trim().toLowerCase();
  return [...appState.customers]
    .sort((a, b) => customerSpend(b.id) - customerSpend(a.id))
    .filter((customer) => !query || [customer.name, customer.email, customer.city, customer.phone].join(" ").toLowerCase().includes(query));
}

function orderStatusInfo(status) {
  if (status === "processing") return { label: "Processing", className: "pending" };
  if (status === "packed") return { label: "Packed", className: "review" };
  if (status === "shipped") return { label: "In transit", className: "review" };
  if (status === "delivered") return { label: "Delivered", className: "approved" };
  if (status === "cancelled") return { label: "Cancelled", className: "declined" };
  return { label: titleCase(status), className: "off" };
}

function sortedOrders() {
  return [...appState.orders].sort(byNewest("placedAt"));
}

function filteredOrders() {
  if (uiState.orderFilter === "all") return sortedOrders();
  return sortedOrders().filter((order) => order.status === uiState.orderFilter);
}

function openEnquiries() {
  return [...appState.enquiries].filter((enquiry) => enquiry.status === "open").sort(byNewest("createdAt"));
}

function transferStatusInfo(status) {
  if (status === "pending") return { label: "Awaiting review", className: "pending" };
  if (status === "review") return { label: "In review", className: "review" };
  if (status === "ready") return { label: "Ready for payment", className: "approved" };
  if (status === "paid") return { label: "Paid", className: "approved" };
  return { label: titleCase(status), className: "off" };
}

function pendingTransfers() {
  return appState.transfers.filter((transfer) => transfer.status === "pending" || transfer.status === "review");
}

function readyTransfers() {
  return appState.transfers.filter((transfer) => transfer.status === "ready");
}

function transferAmountByStatus(status) {
  return appState.transfers
    .filter((transfer) => transfer.status === status)
    .reduce((sum, transfer) => sum + Number(transfer.amount || 0), 0);
}

function maskAccount(number) {
  const digits = String(number || "").replace(/\D/g, "");
  return "•••• •••• " + digits.slice(-4);
}

function payoutAccountMasked() {
  return maskAccount(appState.payoutAccount.accountNumber);
}

function transferBankMarkup(transfer, reveal) {
  if (!reveal) {
    return `
      <span class="bank-locked">${icon("lock")} Account details unlock when this transfer is ready for payment</span>
      <div class="detail-grid bank-masked-grid">
        <div class="detail-item"><span>Bank</span><strong>${esc(transfer.bankName)}</strong></div>
        <div class="detail-item"><span>Account name</span><strong>${esc(transfer.accountName)}</strong></div>
        <div class="detail-item"><span>Account number</span><strong>${maskAccount(transfer.accountNumber)}</strong></div>
      </div>
    `;
  }
  return `
    <div class="bank-reveal">
      <div class="bank-reveal-head">${icon("checkCircle")} Payment details verified</div>
      <div class="detail-grid bank-masked-grid">
        <div class="detail-item"><span>Bank</span><strong>${esc(transfer.bankName)}</strong></div>
        <div class="detail-item"><span>Account name</span><strong>${esc(transfer.accountName)}</strong></div>
        <div class="detail-item"><span>Account number</span><strong class="mono">${esc(transfer.accountNumber)}</strong></div>
        <div class="detail-item"><span>Reference</span><strong class="mono">${esc(transfer.reference)}</strong></div>
      </div>
    </div>
  `;
}

function productProfit(product) {
  const price = Number(product.price || 0);
  return price - Number(product.cost || 0) - paystackFee(price);
}

function productMargin(product) {
  const price = Number(product.price || 0);
  return price > 0 ? (productProfit(product) / price) * 100 : 0;
}

function productHealthInfo(product) {
  const margin = productMargin(product);
  if (margin >= 30) return { label: "Healthy", className: "approved" };
  if (margin >= 15) return { label: "Watch", className: "review" };
  if (margin >= 10) return { label: "Thin", className: "pending" };
  return { label: "Losing money", className: "declined" };
}

function sortedCatalog() {
  return [...appState.catalog].sort((a, b) => Number(b.sold30d) * Number(b.price) - Number(a.sold30d) * Number(a.price));
}

function filteredCatalog() {
  if (uiState.productFilter === "all") return sortedCatalog();
  return sortedCatalog().filter((product) => {
    const info = productHealthInfo(product);
    if (uiState.productFilter === "healthy") return info.label === "Healthy";
    if (uiState.productFilter === "watch") return info.label === "Watch";
    if (uiState.productFilter === "risk") return info.label === "Thin" || info.label === "Losing money";
    return true;
  });
}

function catalogRevenue() {
  return appState.catalog.reduce((sum, product) => sum + Number(product.sold30d || 0) * Number(product.price || 0), 0);
}

function catalogProfit() {
  return appState.catalog.reduce((sum, product) => sum + Number(product.sold30d || 0) * productProfit(product), 0);
}

function catalogRiskCount() {
  return appState.catalog.filter((product) => productMargin(product) < 15).length;
}

function catalogUnits() {
  return appState.catalog.reduce((sum, product) => sum + Number(product.sold30d || 0), 0);
}

function latestProductCheck() {
  return [...appState.productChecks].sort(byNewest("checkedAt"))[0] || null;
}

function vendorFollowersTotal() {
  return appState.vendors.reduce((sum, vendor) => sum + Number(vendor.followers || 0), 0);
}

function wishlistTotal() {
  return appState.vendors.reduce((sum, vendor) => sum + Number(vendor.wishlistSaves || 0), 0);
}

function verifiedVendors() {
  return appState.vendors.filter((vendor) => vendor.verified);
}

function promotionStatusInfo(status) {
  if (status === "live") return { label: "Live", className: "approved" };
  if (status === "scheduled") return { label: "Scheduled", className: "review" };
  if (status === "draft") return { label: "Draft", className: "off" };
  if (status === "ended") return { label: "Ended", className: "off" };
  return { label: titleCase(status), className: "off" };
}

function publicPromotions() {
  return appState.promotions.filter((promotion) => promotion.public && promotion.status !== "draft");
}

function promotionRedemptions() {
  return appState.promotions.reduce((sum, promotion) => sum + Number(promotion.redemptions || 0), 0);
}

function promotionRevenue() {
  return appState.promotions.reduce((sum, promotion) => sum + Number(promotion.revenue || 0), 0);
}

function reviewStatusInfo(status) {
  if (status === "published") return { label: "Published", className: "approved" };
  if (status === "pending") return { label: "Awaiting review", className: "pending" };
  return { label: titleCase(status), className: "off" };
}

function averageRating() {
  if (!appState.reviews.length) return 0;
  return appState.reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / appState.reviews.length;
}

function makeCommerceId(prefix, list, field = "id") {
  let candidate = "";
  do {
    candidate = prefix + "-" + Math.floor(1000 + Math.random() * 8999);
  } while (list.some((entry) => String(entry[field]) === candidate));
  return candidate;
}

function paystackReference() {
  let reference = "";
  do {
    reference = "JOV-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  } while (appState.payments.some((payment) => payment.reference === reference));
  return reference;
}

function paymentItemsLabel(payment) {
  return (payment.items || []).map((item) => item.name + (Number(item.qty || 1) > 1 ? " ×" + item.qty : "")).join(", ");
}

function navCountFor(route) {
  if (route === "transactions") return pendingTransactions().length;
  if (route === "commerce") return pendingTransfers().length + openEnquiries().length;
  if (route === "products") return catalogRiskCount();
  if (route === "marketing") return appState.reviews.filter((review) => review.status === "pending").length;
  return 0;
}
