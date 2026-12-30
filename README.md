# Supershop

Counter sales for a food and cake shop: a cashier picks food, takes the money and prints a cash memo.

| Screen | Who | What |
| --- | --- | --- |
| Cashier | everyone | menu with search and categories, quantities, discount, Cash / bKash / Nagad / Card, change, memo |
| Sales | everyone | totals, memos, reprint. Cashiers see their own memos of today; admins pick dates and void |
| Menu | admin | add, edit, price, picture, activate, delete |
| Settings | admin | shop name, address and phone on the memo; users and passwords |

## Run

Needs Node 22+ and Docker.

    cp .env.example .env              # set DB_PASSWORD
    cp .env.example backend/.env      # same password in DATABASE_URL, and a long JWT_SECRET
    docker compose up -d --wait       # PostgreSQL on localhost:5440
    npm run setup                     # install, create tables, first admin and menu
    npm run build
    npm start                         # http://localhost:3060

The first `npm run setup` prints the password of the `admin` user (or set `ADMIN_PASSWORD` before it).
Other computers in the shop open `http://<server address>:3060`. Set `COOKIE_SECURE=true` behind HTTPS.

Development: `npm run dev --prefix backend` and `npm run dev --prefix app` (http://localhost:5190).
Tests: `npm test`.

## Printing

Print memo opens the browser's print dialog. The memo is 72 mm wide for an 80 mm thermal printer: choose
the printer and its roll paper there, with margins "None" and headers and footers off.

## Rules

- Prices come from the menu on the server. A sale is refused if a price changed while it was being made.
- Every memo keeps its own copy of names and prices, so menu changes never alter old memos.
- Memos are never deleted. An admin can void one with a reason; it stays listed and stops counting.
- The day is the date in Asia/Dhaka.
- Data: the `dbdata` Docker volume and `backend/uploads/`. Back up both.
