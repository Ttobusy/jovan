# BizLedger design

**Idea:** the carbon-copy receipt book. Write a sale once and the copies underneath carry it into stock, cash, profit and debts. The bot drafts on a slip, and a person's approval is a red rubber stamp.

## Colour (tokens in `src/app/globals.css`)
| Token | Light value | Used for |
|---|---|---|
| `field` | #0E3B2E | The desk: header, sidebar, bot panel, main buttons |
| `field-700` | #1D6450 | Hover, the person's chat messages |
| `canvas` / `surface` | #E9EDEA / white | Page and cards |
| `ink` | #10231C | Text |
| `accent` | #0E6B4A | Links, focus |
| `paper` | #FDFEFC | Slips, light buttons on green |
| `slip-pink` / `slip-blue` / `slip-mint` | #F6C9CF / #BFD9EE / #C4E5CF | Stock / cash / profit copies, and section backgrounds |
| `stamp` | #D2352B | The bot and approvals only |
| `chart-1` / `chart-2` | green / blue | Charts. Checked for colour-blind separation in light and dark |

Dark mode has its own values. Slips stay paper-coloured in both.

## Type
Schibsted Grotesk (`font-display`) for headings, big prices and stamps. Inter (`font-sans`) for everything else. Figures on slips use Inter with tabular numbers (`tnum`). `font-mono` is only for API keys and code.

## Parts
- `.slip`: paper with a torn edge. `.leader`: label, dots, value. `.stamp`: the approval mark.
- Radius is small, like paper: 5 to 12px. Shadows are rare.
- `FitNumber`: a headline amount shrinks to fit its card. Never cut off a figure.
- Tap targets are at least 44px on phones. Fields use 16px text so iPhones don't zoom.

## Motion
| Scene | What moves | What it says |
|---|---|---|
| Hero | The receipt prints | This is a receipt book |
| Free with JOVAN (second section) | The yearly price is struck out for ₦0, then a JOVAN order writes itself into the books | Why it is free, and what you get |
| One sale, four more books | The pad tilts and its copies come apart | One entry updates everything |
| Name your bot | Slips slide in and get stamped | It drafts, you approve |
| Last working day | A till roll moves sideways | It covers the whole day |
| How you get in | Four red lines run to one book | Ways to link a company |
| Who sees what | Figures are blacked out by role | Staff don't see profit |
| Closing | The day's slips land on a spike | Start tonight |

Only transform, opacity and clip-path move. Scrolling is never taken over. Phones have their own simpler version, and reduced-motion visitors see the finished picture. Inside the app, motion is short: page in, slip in, stamp.

## Voice
Plain words a shop owner uses: "money owed to me". Say what happened and what to do next. Example figures must add up and be labelled as examples. No invented customers, reviews or totals.

## Avoid
Gradients, glass, blobs, emoji icons, rows of matching cards, stamp red for anything but the bot and approvals.
