import type { Template } from "./types";

/** One list for the landing page, signup setup and the app's business switcher. */
export interface BusinessType {
  id: Template;
  /** Short label used in the home strip. */
  short: string;
  /** Full label used in setup. */
  name: string;
  description: string;
}

export const BUSINESS_TYPES: readonly BusinessType[] = [
  {
    id: "retail",
    short: "Shops",
    name: "Shop & retail",
    description: "Buy stock, sell it over the counter, keep an eye on what is left.",
  },
  {
    id: "restaurant",
    short: "Restaurants",
    name: "Restaurant & food",
    description: "Plates, drinks, ingredients and daily takings.",
  },
  {
    id: "salon",
    short: "Salons",
    name: "Salon & beauty",
    description: "Services by session, plus the products you sell.",
  },
  {
    id: "pharmacy",
    short: "Pharmacies",
    name: "Pharmacy",
    description: "Medicines, supplements and everyday health products.",
  },
  {
    id: "services",
    short: "Repairs",
    name: "Services & repairs",
    description: "Jobs, call-out fees and the parts you fit.",
  },
] as const;
