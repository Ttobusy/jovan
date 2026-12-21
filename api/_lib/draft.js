// Deterministic storefront drafting from a vendor's brief.
// Used when no AI key is configured - it reads the prompt (category, city,
// colour, tone, services, delivery) and builds tailored copy. Clearly labelled
// as a template draft in the UI; never pretends to be a model.

export const TEMPLATES = {
  editorial: { name: 'Editorial', palette: { paper: '#f7f2e9', surface: '#fffdf8', ink: '#241a16', muted: '#6b5b52', accent: '#a64f30', soft: '#f0e8da' } },
  midnight: { name: 'Midnight', palette: { paper: '#161311', surface: '#211c18', ink: '#f5ede2', muted: '#b8a99d', accent: '#e3bd74', soft: '#2c2520' } },
  market: { name: 'Market', palette: { paper: '#f4f1e8', surface: '#fffdf5', ink: '#1f2a22', muted: '#5d6b61', accent: '#2f5d46', soft: '#e7e9dd' } },
  minimal: { name: 'Minimal', palette: { paper: '#fbfbf9', surface: '#ffffff', ink: '#111111', muted: '#666666', accent: '#111111', soft: '#f0f0ec' } }
};

const CATEGORIES = [
  {
    id: 'food', label: 'food and drink', accent: '#b0791f',
    words: ['cake', 'bakery', 'pastry', 'food', 'restaurant', 'jollof', 'snack', 'drink', 'juice', 'catering', 'chef', 'small chops', 'bread', 'honey', 'palm oil', 'garri', 'egusi'],
    headlines: ['Baked fresh, shared happily.', 'Food made to gather around.', 'From our kitchen to your table.'],
    featured: 'This week in the kitchen', aboutTitle: 'How we cook'
  },
  {
    id: 'fashion', label: 'fashion', accent: '#a64f30',
    words: ['fashion', 'clothes', 'clothing', 'ankara', 'adire', 'bag', 'shoe', 'jewel', 'jewellery', 'jewelry', 'wear', 'tailor', 'dress', 'scarf', 'fabric'],
    headlines: ['Wear something with a story.', 'Cut, sewn and finished by hand.', 'Made for the way you move.'],
    featured: 'New pieces', aboutTitle: 'How we make'
  },
  {
    id: 'home', label: 'home and living', accent: '#2f5d46',
    words: ['ceramic', 'pottery', 'mug', 'bowl', 'vase', 'home', 'furniture', 'candle', 'decor', 'kitchen', 'plant', 'interior'],
    headlines: ['Made slowly. Loved loudly.', 'Objects for the everyday.', 'A calmer corner of home.'],
    featured: 'From the workshop', aboutTitle: 'Our craft'
  },
  {
    id: 'beauty', label: 'beauty and care', accent: '#b65a7a',
    words: ['beauty', 'skincare', 'skin', 'cosmetic', 'soap', 'shea', 'makeup', 'hair', 'perfume', 'lotion', 'beard'],
    headlines: ['Care that shows.', 'Kind to your skin, made here.', 'Glow, without the noise.'],
    featured: 'Favourites', aboutTitle: 'What is in it'
  },
  {
    id: 'electronics', label: 'electronics', accent: '#2d4e6b',
    words: ['electronic', 'phone', 'gadget', 'laptop', 'charger', 'repair', 'tv', 'speaker', 'cable', 'accessor'],
    headlines: ['Tech that just works.', 'Checked, fixed, guaranteed.', 'Gadgets, handled properly.'],
    featured: 'In stock now', aboutTitle: 'How we check'
  },
  {
    id: 'services', label: 'creative services', accent: '#5b4b8a',
    words: ['service', 'consult', 'photographer', 'photography', 'design', 'studio', 'tutorial', 'class', 'coach', 'printing', 'event', 'planner', 'makeup artist'],
    headlines: ['Your idea, made real.', 'Good work, done properly.', 'Let us make something.'],
    featured: 'Selected work', aboutTitle: 'How we work'
  },
  {
    id: 'digital', label: 'digital goods', accent: '#2d4e6b',
    words: ['digital', 'ebook', 'book', 'template', 'course', 'music', 'art', 'print', 'download'],
    headlines: ['Made once. Yours forever.', 'Download it, keep it.', 'Files that do the work.'],
    featured: 'Popular downloads', aboutTitle: 'What you get'
  },
  {
    id: 'others', label: 'independent business', accent: '#a64f30',
    words: [],
    headlines: ['Made with care. Found right here.', 'Your work, easy to find.', 'Small shop, real people.'],
    featured: 'Featured this season', aboutTitle: 'Our story'
  }
];

const CITIES = ['lagos', 'abuja', 'port harcourt', 'ibadan', 'kano', 'enugu', 'benin city', 'kaduna', 'uyo', 'owerri', 'jos', 'abeokuta', 'onitsha', 'maiduguri', 'akure', 'calabar', 'katsina', 'sokoto'];

const COLORS = [
  ['gold', '#c9a24d'], ['green', '#2f5d46'], ['pink', '#b65a7a'], ['blue', '#2d4e6b'],
  ['brown', '#6b4a32'], ['black', '#1c1a18'], ['red', '#9b2d1f'], ['purple', '#5b4b8a'],
  ['orange', '#c46a2f'], ['white', '#f7f2e9'], ['yellow', '#c9a24d'], ['teal', '#2f6b6b']
];

const TONES = [
  { id: 'minimal', words: ['minimal', 'clean', 'simple', 'quiet'], label: 'simple' },
  { id: 'luxury', words: ['luxury', 'premium', 'elegant', 'luxe'], label: 'considered' },
  { id: 'bold', words: ['bold', 'loud', 'fun', 'playful', 'colourful', 'colorful'], label: 'bold' },
  { id: 'warm', words: ['warm', 'cozy', 'homely', 'friendly'], label: 'warm' }
];

function firstSentence(brief) {
  return String(brief || '').split(/[.!?\n]/)[0]?.trim().slice(0, 140) || '';
}

export function analyseBrief(brief) {
  const text = String(brief || '').toLowerCase();
  const category = CATEGORIES.find((c) => c.words.some((w) => text.includes(w))) || CATEGORIES[CATEGORIES.length - 1];
  const city = CITIES.find((c) => text.includes(c));
  const color = COLORS.find(([word]) => text.includes(word));
  const tone = TONES.find((t) => t.words.some((w) => text.includes(w)));
  return {
    text,
    category,
    city: city ? city.replace(/\b\w/g, (m) => m.toUpperCase()) : null,
    color: color ? color[1] : null,
    tone: tone || null,
    services: /service|repair|consult|photograph|makeup art|tutorial|class|booking|book a/.test(text),
    delivery: /deliver|shipping|nationwide|courier|send/.test(text),
    first: firstSentence(brief)
  };
}

export function buildTemplateDraft({ template = 'editorial', vendor = {}, brief = '' } = {}) {
  const a = analyseBrief(brief);
  const base = (TEMPLATES[template] || TEMPLATES.editorial).palette;
  const accent = a.color || a.category.accent;
  const palette = { ...base, accent };

  const name = vendor.name || 'Our store';
  const pick = a.category.headlines[Math.abs((brief.length + (a.tone?.id || '').length)) % a.category.headlines.length];
  const cityLine = a.city ? ` Based in ${a.city}.` : '';
  const deliveryLine = a.delivery ? ' We deliver nationwide.' : ' Local delivery, arranged with you.';
  const cta = a.services ? 'Book a session' : 'Shop the collection';

  return {
    palette,
    hero: {
      eyebrow: `${name} · ${a.category.label}${a.city ? ' · ' + a.city : ''}`,
      title: pick,
      subtitle: (a.first ? a.first + '. ' : '') + `${a.category.label[0].toUpperCase()}${a.category.label.slice(1)} made by people, not machines.`,
      cta
    },
    about: {
      title: a.category.aboutTitle,
      body: `${name} is ${a.city ? 'a ' + a.city + '-based' : 'an independent'} ${a.category.label} business. ${brief.trim().slice(0, 500)} ${deliveryLine} Every order is handled by the people who make it, and we keep you updated from order to delivery.`
    },
    sections: ['hero', 'featured', 'about', 'contact'].concat(a.services || brief.length > 180 ? ['story'] : []),
    featured: {
      title: a.category.featured,
      blurb: a.services ? 'A few projects we are proud of right now.' : 'A few of the pieces we are proud of right now.'
    },
    contact: {
      blurb: `Questions? Reach us on WhatsApp or email - we answer within one business day.${deliveryLine}`
    },
    captions: [
      `${pick} New from ${name}${a.city ? ' in ' + a.city : ''}.`,
      `${a.category.label[0].toUpperCase()}${a.category.label.slice(1)} done ${a.tone?.label || 'with care'}. Support a small Nigerian business.`,
      a.first ? a.first.slice(0, 200) : `Find ${name} on JOVAN - Naira prices, real people.`
    ]
  };
}
