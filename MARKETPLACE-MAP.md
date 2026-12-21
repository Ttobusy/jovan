# Marketplace redesign map

From `jovan-marketplace-prompt.md` (21 Dec). Nothing changed yet - this is the
audit and the list of new data, for approval.

## 1. What the marketplace does now

| Page | Features | Data |
|---|---|---|
| `marketplace.html` | Search by title, category chips (real categories), min/max Naira, in-stock, sort (new/price), 24 per page + Load more, store directory, followed stores row, result count, retry state | `public_products`, `public_vendors`, `categories`, `store_follows` |
| `product.html` | Photo + thumbnails, Naira price + compare-at, stock badge, description, quantity, Add to cart, Buy now, related products, published reviews | `public_products`, `reviews` |
| `store.html` | Themed hero (banner-less cover, logo, tagline, category), about card, Follow, product grid, share link via URL | `public_vendors`, `public_products`, `store_follows` |
| `cart.html` | Flat item list, quantity, remove, subtotal | localStorage cart |
| Search | Title contains (ilike), category, price, stock, sort | as above |

Already working: stores, products, images, cart, checkout, payments, reviews,
following, categories, themes, written content.

## 2. What needs new data (yes/no before I build it)

| Need | New data | Why |
|---|---|---|
| Location filter, "delivery fee by area" | `vendors.state` and `vendors.city`; `delivery_zones` (vendor, state, fee, free-over) | Stores have no location today; delivery is one flat fee |
| Save heart / wishlist | `wishlists` (customer_id, product_id) | No saved-products table |
| Ratings on cards | a `product_ratings` view (avg, count from published reviews) | Reviews exist but no aggregate |
| Popularity sort | a `product_popularity` view (sold count from paid order items) | No sales count exposed |
| Variants | `product_variants` (product, name, price, stock, sku) | Products are single-SKU |
| Shop collections | `collections` + `collection_products` | Stores have no collections |
| Search suggestions | none | Queries products + shops directly |
| Recently viewed | none - `localStorage` | Per device is enough |
| Cart grouped by shop | none | Cart items already carry the vendor |
| Bottom tabs on phones | none | UI only |

## 3. Layout map (to the new design)

- **Top**: large search with product/shop suggestions, cart, account.
- **Chips**: real categories, sideways scroll.
- **Home rows**: New on JOVAN, Shops to follow, From shops you follow,
  Recently viewed, then the endless product grid with Load more.
- **Product card**: square photo, name, shop, Naira price, save heart, real
  rating only when it exists.
- **Shop card**: cover, logo, name, category, Follow, three product photos.
- **Product page**: swipeable photos, variants (pending), stock, delivery by
  area (pending), sticky Add to cart / Buy now, more from the shop, reviews.
- **Shop page**: cover, follow, share, collections (pending), search within.
- **Search results**: category, price, location (pending), in stock; sort
  newest, price, popularity (pending).
- **Cart**: grouped by shop.
- **Phone**: bottom tabs Home, Search, Cart, Orders, Account.

Look: the brief's palette is already JOVAN's default dark theme, DM Sans for
UI and Fraunces for section titles, rounded corners, light mode available.

## 4. Stages

1. **Home + search**: rows, cards, chips, suggestions, skeletons, phone tabs,
   real-data-only ratings/popularity once the views exist.
2. **Product + shop pages**: swipe gallery, sticky actions, shop search,
   more from shop, share.
3. **Cart grouped by shop + following + saved**.
4. **New-data features** (location, delivery zones, variants, collections,
   wishlist) after your yes/no.

## 5. Can start without approval of new data

- Home rows from existing data + recently viewed (local)
- Search suggestions for products and shops
- Shop cards with cover/logo/category/follow/three photos
- Cart grouped by shop
- Phone bottom tabs
- Skeletons, empty and error states, lazy images

Needs your approval (new tables/columns): location filter, delivery zones,
variants, collections, wishlist.
