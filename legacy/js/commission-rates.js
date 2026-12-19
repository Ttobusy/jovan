(function (root, factory) {
  "use strict";
  const rates = factory();
  root.JovanCommissionRates = rates;
  if (typeof module === "object" && module.exports) module.exports = rates;
}(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  const categories = Object.freeze([
    { id: "audio_hifi", name: "Audio & Hi-Fi", basisPoints: 1400 },
    { id: "beauty_appliances", name: "Beauty Appliances", basisPoints: 1200 },
    { id: "cameras", name: "Cameras", basisPoints: 1100 },
    { id: "desktop_peripherals", name: "Desktop & Peripherals", basisPoints: 1100 },
    { id: "diapers", name: "Diapers", basisPoints: 1900 },
    { id: "electronics_accessories", name: "Electronics Accessories", basisPoints: 1600 },
    { id: "fashion", name: "Fashion", basisPoints: 1700 },
    { id: "gaming_consoles", name: "Gaming Consoles", basisPoints: 1100 },
    { id: "generators", name: "Generators", basisPoints: 1100 },
    { id: "grocery", name: "Grocery", basisPoints: 2200 },
    { id: "health_beauty", name: "Health & Beauty", basisPoints: 1900 },
    { id: "hifi_stereo", name: "Hi-Fi & Stereo", basisPoints: 1400 },
    { id: "home", name: "Home", basisPoints: 2000 },
    { id: "kids_baby", name: "Kids & Baby", basisPoints: 1600 },
    { id: "kitchen_dining", name: "Kitchen & Dining", basisPoints: 2000 },
    { id: "laptops", name: "Laptops", basisPoints: 800 },
    { id: "large_appliances", name: "Large Appliances", basisPoints: 1100 },
    { id: "lighting_home", name: "Lighting & Home", basisPoints: 2000 },
    { id: "luggage_travel", name: "Luggage & Travel", basisPoints: 1600 },
    { id: "mobile_accessories", name: "Mobile Accessories", basisPoints: 1600 },
    { id: "mobile_phones", name: "Mobile Phones", basisPoints: 700 },
    { id: "musical_instruments", name: "Musical Instruments", basisPoints: 1600 },
    { id: "others", name: "Others", basisPoints: 1600 },
    { id: "small_appliances", name: "Small Appliances", basisPoints: 1300 },
    { id: "sporting_goods", name: "Sporting Goods", basisPoints: 1600 },
    { id: "tablets", name: "Tablets", basisPoints: 1100 },
    { id: "televisions", name: "Televisions", basisPoints: 800 },
    { id: "tobacco", name: "Tobacco", basisPoints: 1600 },
    { id: "video_games", name: "Video Games", basisPoints: 1600 }
  ].map(function (category) { return Object.freeze(category); }));

  function resolve(value) {
    const normalized = String(value || "").trim().toLowerCase();
    return categories.find(function (category) {
      return category.id === normalized || category.name.toLowerCase() === normalized;
    }) || null;
  }

  function calculateCommissionKobo(amountKobo, categoryValue) {
    const category = resolve(categoryValue);
    if (!category || !Number.isSafeInteger(amountKobo) || amountKobo < 0 ||
      amountKobo > Number.MAX_SAFE_INTEGER / category.basisPoints) return null;
    return Math.round(amountKobo * category.basisPoints / 10000);
  }

  return Object.freeze({
    categories: categories,
    calculateCommissionKobo: calculateCommissionKobo,
    resolve: resolve,
    fallback: categories.find(function (category) { return category.id === "others"; })
  });
}));
