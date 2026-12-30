# Supershop

Point of sale for a shop of any kind. A setup wizard shapes it to the business; the cashier sells and prints a memo.

## What works today

| Area | |
| --- | --- |
| Setup wizard | business profile, 15 business types (all editable), currency and formats, categories, units, product fields, modules, payment methods, tax, receipt, owner account |
| Cashier | search, categories, quantities, discount, tax (added or included), any payment method, change, customer name and phone |
| Memo | 58 mm, 80 mm or A4 through the browser's print dialog, logo and business details |
| Sales | totals by payment method, discounts, tax, products sold, reprint, void with a reason |
| Products | price, category, unit, the business's own fields, picture, activate, delete |
| Users | Owner, Administrator, Manager, Cashier and your own roles, with permission per action |
| Language | English and Bangla screens (server error messages are English) |

**Not built yet:** stock, purchases, suppliers, customer records, expenses, returns and refunds, due or split
payment, hold and quotations, barcode, variants, weighed quantities, reports and export, automatic backup,
branches, offline use without the server, payment gateways. Payment methods are only recorded.

## Run

Needs Node 22+ and Docker.

    cp .env.example .env              # set DB_PASSWORD
    cp .env.example backend/.env      # same password in DATABASE_URL, and a long JWT_SECRET
    docker compose up -d --wait       # PostgreSQL on localhost:5440
    npm run setup                     # install and create the tables
    npm run build
    npm start                         # http://localhost:3060

The first visit opens the setup wizard. Do it straight away: until then anyone who can reach the server can.
Other computers in the shop open `http://<server address>:3060`. Without HTTPS, passwords cross the network
unencrypted; behind HTTPS set `COOKIE_SECURE=true`.

Development: `npm run dev --prefix backend` and `npm run dev --prefix app` (http://localhost:5190).
Tests: `npm test` (they use a temporary database and drop it afterwards).

## Update

    docker compose exec -T db pg_dump -U supershop supershop > backups/$(date +%F).sql
    npm run setup && npm run build    # then restart npm start

## Rules

- Every record belongs to one business, and every request is limited to the signed-in user's business.
- Prices and tax come from the server. A sale is refused if they changed while it was being made.
- Every memo keeps its own names, prices and tax. Memos are never deleted; a void one stays listed.
- The day is the date in the business's time zone.
- Data is in the `dbdata` Docker volume and `backend/uploads/`. Back up both.
