# Supershop

Point of sale for a shop of any kind. A setup wizard shapes it to the business; the cashier sells and prints a memo.

## Screenshots

All shown with a demo shop and made-up data.

### Counter
![Counter: product grid, current memo and totals](docs/screenshots/counter.png)

### Dashboard
![Dashboard: sales, profit, best sellers and low stock](docs/screenshots/dashboard.png)

| Payment with QR | Cash memo |
| --- | --- |
| ![Payment window with bKash QR](docs/screenshots/payment.png) | ![Printed-style cash memo](docs/screenshots/memo.png) |
| **Products** | **Inventory** |
| ![Product list](docs/screenshots/products.png) | ![Stock levels and value](docs/screenshots/inventory.png) |
| **Reports** | **Payment QR poster** |
| ![Reports and profit](docs/screenshots/reports.png) | ![Payment numbers and QR codes](docs/screenshots/payment-qr.png) |

<img src="docs/screenshots/mobile.png" alt="Dashboard on a phone" width="260">

## What works today

| Menu | |
| --- | --- |
| Dashboard | today, 7 and 30 days, net profit, 14-day chart, best and slow sellers, low stock |
| Payment QR | your bKash, Nagad or bank numbers with their QR codes, shown at payment and printable as a poster |
| Kitchen | orders by table or takeaway (restaurant module) |
| Counter | barcode scanning (F2 search, F9 charge), categories, grid or list, variants, weighed goods, line and memo discounts, price change by permission, split payment, due, change, customer |
| Sales | search, date ranges, dues, collect a due, return goods, void, reprint, CSV export |
| Held & quotations | hold a memo, save and print a quotation, turn either into a sale |
| Customers | records, purchase and payment history, dues and collection |
| Products | SKU, barcode, cost and selling price, variants, pictures, your own fields, CSV import and export, price change by percent, barcode labels |
| Inventory | stock in, out, count, damaged, expired, low stock, full movement history, value at cost |
| Purchases | suppliers, orders, goods received, payments, returns to supplier |
| Expenses | by date and category, export |
| Cash drawer | open and close a shift, expected against counted cash |
| Reports | by day, product, category, method, cashier; profit; Excel (CSV) and print |
| Optional modules | loyalty points, batches and expiry, serial numbers and warranty, prescriptions, restaurant, branches with their own stock and transfers |
| Also | wholesale price and standing customer discount, bundles, buying in packs, nightly backup |
| Settings | business, logo, brand colour, region and tax, modules, product fields, payment methods, receipt (58/80 mm, A4), users, roles, data download, activity log |

Screens are in English or Bangla (server error messages are English), light or dark, and work on phones.

**Payments** are recorded, not collected: the customer pays with their own app and you note the transaction
number. Confirming a payment automatically needs a gateway and a merchant account.

**If the server can't be reached**, a counter that is already open keeps selling: sales wait in that browser,
a provisional memo can be printed, and they are sent when the server returns. Do not reload or close the page
during the outage. A sale the server then refuses (a price changed, say) is shown for you to deal with.

**Not built:** automatic payment gateways, a different price per branch, a kitchen printer, barcode scales.

## Install

With Docker only: run `sh install.sh` (Linux, macOS) or double-click `install.bat` (Windows), then open
http://localhost:3060. Run it again after an update. Nightly backup on Linux: `sh scripts/schedule-backup.sh`.

## Run for development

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

## Backup and update

    npm run backup                    # database and pictures into backups/

To restore (this replaces what is there now): stop the app, then

    docker compose exec -T db psql -U supershop -v ON_ERROR_STOP=1 --single-transaction supershop < backups/<file>.sql
    tar -xzf backups/<file>-uploads.tar.gz -C backend

To update: `npm run backup && npm run setup && npm run build`, then restart `npm start`.

## Rules

- Every record belongs to one business, and every request is limited to the signed-in user's business.
- Prices and tax come from the server. A sale is refused if they changed while it was being made.
- Every memo keeps its own names, prices and tax. Memos are never deleted; a void one stays listed.
- Stock changes only through a recorded movement. Money paid back is recorded, not erased.
- The day is the date in the business's time zone.
- Data is in the `dbdata` Docker volume and `backend/uploads/`. Back up both.
