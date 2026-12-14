# JOVAN Customer Notice

## 📱 Customer Experience — Public Website

This `dash/customer/` directory contains documentation and notes about the customer experience. The actual JOVAN customer dashboard does not exist in this repository — customers interact through the **public JOVAN website**:

**🌐 https://jovanon.vercel.app**

## What Customers Can Do

| Feature | Description |
|---|---|
| **Browse storefronts** | View products from all vendors |
| **Leave reviews** | Rate and review purchased products |
| **Follow stores** | Get notified about restocks and new products |
| **Wishlist** | Save favorite products |
| **Make purchases** | Complete transactions via Paystack |
| **View promotions** | See active promo codes and discounts |

## Dashboard vs Website

| Aspect | Vendor Dashboard (`dash/vendor/`) | Customer Experience (`https://jovanon.vercel.app`) |
|---|---|---|
| **Access** | Vendor-only, requires login | Open to anyone |
| **Purpose** | Manage store, track sales, payouts | Shop, review, follow |
| **Features** | Products, Paystack, transfers, marketing | Catalog, reviews, wishlist, promotions |
| **Money** | Tracks reconciled transactions | Holds real Paystack funds |
| **Authentication** | Login required (`maya@jovan.co`) | No login needed for browsing |

## Files in This Repository

| File/Folder | Purpose |
|---|---|
| `dash/vendor/` | Vendor dashboard source code |
| `dash/customer/` | Customer experience documentation |
| `ARCHITECTURE_NOTES.md` | System design for both vendors and customers |
| `dash/index.html` | Entry point (vendor login) |

## Customer Flow (External)

1. Visit `https://jovanon.vercel.app`
2. Browse vendor storefronts
3. Add products to cart
4. Checkout via Paystack
5. Leave reviews after delivery
6. Follow stores for updates

## Vendor-Customer Relationship

- **Vendors** manage their storefront via the dashboard
- **Customers** shop on the public website
- **Both** use Naira (₦) for all transactions
- **Paystack** processes payments for both sides
- **JOVAN** reconciles vendor transactions only

---

*This notice is part of the `dash/customer/` organization to clarify the vendor/customer file separation.*