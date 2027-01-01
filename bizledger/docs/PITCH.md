# What BizLedger does, and how to pitch it

## In one sentence
You write a sale once, and BizLedger updates your stock, cash, profit and who owes you, with a bot you name yourself that writes up the rest for you to approve.

## Who it is for
Shops, salons, restaurants, pharmacies and other small businesses in Nigeria that keep records in a book, on WhatsApp or in Excel, and have a few staff but no accountant on site.

## What it does
| Job | What happens |
|---|---|
| Sales | Tap products, take payment, send the receipt on WhatsApp. Part payment creates the debt |
| Stock | Goes down with each sale. Warns you when it is low |
| Expenses | Recorded by category. Bills that repeat are brought up when due |
| Debts | Who owes you and who you owe, with reminders already written |
| Payroll | Each person's base, bonus, deductions and take-home. You pay from your bank and mark it paid |
| Reports | Profit, cash, best sellers and expenses, for any dates, as PDF or Excel |
| Staff | Owner, manager and sales roles. Sales staff never see cost, profit or payroll |
| The bot | Understands "fuel 18,500 and give Ada a 10,000 bonus", drafts both, and waits for approval. It also handles products, prices, restocking, debts, voids, staff, team access and settings |

## How a company links its business
1. **Spreadsheet (most companies).** Connect, choose an Excel or CSV file of products, customers, debts, staff, expenses or past sales, check the columns, import. Up to 1,000 rows at a time.
2. **Bank statement.** Download it from the bank as Excel or CSV and import it. Money out becomes expenses. Nobody gives us a bank login.
3. **Website or till.** The owner makes a key under Connect. Their developer sends each order to `/api/v1/sales`. Repeats are counted once.
4. **Staff.** Each person signs up, then the owner adds them by email in Settings, Team.

## The two-minute pitch
1. Ask: "What did you make last month, after costs?" Most owners will have to guess.
2. Open the live demo on your phone. Ask them to name the bot.
3. Type a real expense of theirs. Let them press Approve, then show the profit change.
4. Type "who owes me?" and open one of the reminders.
5. Say: "₦5,000 a month for the whole business, however many staff. The first 14 days are free."
6. Offer to import their price list while you are there.

## Questions you will get
- **Can it move my money?** No. It has no access to any bank account.
- **What if the AI gets it wrong?** Nothing is saved until you approve the slip, and a mistake can be voided.
- **Can my staff see my profit?** Sales staff can't. Managers can. Only the owner sees payroll.
- **What if I leave?** Download everything from Settings.

## Don't promise these yet
- PAYE, pension or VAT calculations
- Live bank connections, or sending salaries
- Recording sales with no internet
- Paying for the subscription online (Paystack isn't connected, so agree payment directly for now)
