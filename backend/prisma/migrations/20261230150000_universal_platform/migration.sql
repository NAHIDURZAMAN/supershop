-- Food shop -> universal platform. Existing data is carried over into one business.

-- CreateTable
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'general',
    "description" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "postalCode" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "website" TEXT NOT NULL DEFAULT '',
    "registrationNo" TEXT NOT NULL DEFAULT '',
    "taxId" TEXT NOT NULL DEFAULT '',
    "openingHours" TEXT NOT NULL DEFAULT '',
    "logoUrl" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'BDT',
    "currencySymbol" TEXT NOT NULL DEFAULT '৳',
    "decimals" INTEGER NOT NULL DEFAULT 2,
    "language" TEXT NOT NULL DEFAULT 'en',
    "numberLocale" TEXT NOT NULL DEFAULT 'en-IN',
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Dhaka',
    "dateFormat" TEXT NOT NULL DEFAULT 'dd MMM yyyy',
    "hour12" BOOLEAN NOT NULL DEFAULT true,
    "units" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "modules" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "taxName" TEXT NOT NULL DEFAULT 'VAT',
    "taxRate" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
    "receiptTitle" TEXT NOT NULL DEFAULT 'CASH MEMO',
    "receiptFooter" TEXT NOT NULL DEFAULT '',
    "receiptWidth" INTEGER NOT NULL DEFAULT 80,
    "receiptShowCashier" BOOLEAN NOT NULL DEFAULT true,
    "nextMemoNo" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "permissions" TEXT[],
    "isOwner" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attribute" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "position" INTEGER NOT NULL,

    CONSTRAINT "Attribute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentMethod" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isCash" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL,

    CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT,
    "searchText" TEXT NOT NULL DEFAULT '',
    "categoryId" TEXT,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitPrice" DECIMAL(14,3) NOT NULL,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "icon" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Role_businessId_name_key" ON "Role"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Category_businessId_name_key" ON "Category"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Attribute_businessId_label_key" ON "Attribute"("businessId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethod_businessId_name_key" ON "PaymentMethod"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Product_businessId_nameKey_key" ON "Product"("businessId", "nameKey");

-- CreateIndex
-- (sales)

-- CreateIndex

-- CreateIndex


-- Old sales keep their ids, numbers and amounts.
DROP INDEX "Sale_clientKey_key";
DROP INDEX "Sale_date_idx" ;
DROP INDEX "Sale_memoNo_key";
ALTER TABLE "SaleItem" DROP CONSTRAINT "SaleItem_foodId_fkey";
ALTER TABLE "SaleItem" RENAME COLUMN "foodId" TO "productId";
ALTER TABLE "User" ADD COLUMN "businessId" TEXT, ADD COLUMN "roleId" TEXT, ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Sale" ADD COLUMN "businessId" TEXT,
  ADD COLUMN "isCash" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "requestHash" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "tax" DECIMAL(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN "taxInclusive" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "taxName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "taxRate" DECIMAL(6,3) NOT NULL DEFAULT 0,
  ALTER COLUMN "memoNo" DROP DEFAULT,
  ALTER COLUMN "subtotal" TYPE DECIMAL(14,3), ALTER COLUMN "discount" TYPE DECIMAL(14,3), ALTER COLUMN "total" TYPE DECIMAL(14,3),
  ALTER COLUMN "received" TYPE DECIMAL(14,3), ALTER COLUMN "change" TYPE DECIMAL(14,3);
DROP SEQUENCE IF EXISTS "Sale_memoNo_seq";
ALTER TABLE "SaleItem" ALTER COLUMN "unitPrice" TYPE DECIMAL(14,3), ALTER COLUMN "subtotal" TYPE DECIMAL(14,3);

-- The one existing business (a fresh install has no users and gets the setup wizard instead).
INSERT INTO "Business" ("id", "name", "type", "address", "phone", "receiptFooter", "country", "units", "modules", "nextMemoNo")
SELECT gen_random_uuid()::text,
       COALESCE((SELECT "name" FROM "Shop" WHERE "id" = 1), 'Supershop'),
       'bakery',
       COALESCE((SELECT "address" FROM "Shop" WHERE "id" = 1), ''),
       COALESCE((SELECT "phone" FROM "Shop" WHERE "id" = 1), ''),
       COALESCE((SELECT "footer" FROM "Shop" WHERE "id" = 1), ''),
       'Bangladesh',
       ARRAY['piece','plate','cup','kg','gram','box','packet','dozen'],
       ARRAY['discounts','customers'],
       COALESCE((SELECT max("memoNo") FROM "Sale"), 0) + 1
WHERE EXISTS (SELECT 1 FROM "User");

INSERT INTO "Role" ("id", "businessId", "name", "permissions", "isOwner")
SELECT gen_random_uuid()::text, b."id", r.name, r.permissions, r.owner
FROM "Business" b, (VALUES
  ('Owner', ARRAY[]::TEXT[], true),
  ('Cashier', ARRAY['sales.create','sales.discount'], false)
) AS r(name, permissions, owner);

UPDATE "User" u SET "businessId" = r."businessId", "roleId" = r."id"
FROM "Role" r WHERE r."name" = CASE WHEN u."role" = 'ADMIN' THEN 'Owner' ELSE 'Cashier' END;

INSERT INTO "PaymentMethod" ("id", "businessId", "name", "isCash", "position")
SELECT gen_random_uuid()::text, b."id", m.name, m.cash, m.position
FROM "Business" b, (VALUES ('Cash', true, 1), ('bKash', false, 2), ('Nagad', false, 3), ('Card', false, 4)) AS m(name, cash, position);

INSERT INTO "Category" ("id", "businessId", "name", "position")
SELECT gen_random_uuid()::text, b."id", c.name, c.position
FROM "Business" b, (VALUES ('Cakes', 1), ('Drinks', 2), ('Snacks', 3), ('Meals', 4), ('Fruits', 5)) AS c(name, position);

INSERT INTO "Product" ("id", "businessId", "name", "nameKey", "searchText", "categoryId", "unitPrice", "icon", "imageUrl", "active", "sortOrder", "deletedAt", "createdAt", "updatedAt")
SELECT f."id", b."id", f."name", f."nameKey", f."nameEn", c."id", f."unitPrice", f."icon", f."imageUrl", f."active", f."sortOrder", f."deletedAt", f."createdAt", f."updatedAt"
FROM "FoodItem" f CROSS JOIN "Business" b
LEFT JOIN "Category" c ON c."businessId" = b."id" AND lower(c."name") = f."category";

UPDATE "Sale" s SET "businessId" = b."id",
  "isCash" = (s."method" = 'CASH'),
  "method" = CASE s."method" WHEN 'CASH' THEN 'Cash' WHEN 'BKASH' THEN 'bKash' WHEN 'NAGAD' THEN 'Nagad' WHEN 'CARD' THEN 'Card' ELSE s."method" END
FROM "Business" b;

ALTER TABLE "User" DROP COLUMN "role", ALTER COLUMN "businessId" SET NOT NULL, ALTER COLUMN "roleId" SET NOT NULL;
ALTER TABLE "Sale" ALTER COLUMN "businessId" SET NOT NULL;
DROP TABLE "FoodItem";
DROP TABLE "Shop";

CREATE INDEX "Sale_businessId_date_idx" ON "Sale"("businessId", "date");
CREATE UNIQUE INDEX "Sale_businessId_memoNo_key" ON "Sale"("businessId", "memoNo");
CREATE UNIQUE INDEX "Sale_businessId_clientKey_key" ON "Sale"("businessId", "clientKey");

-- AddForeignKey
ALTER TABLE "Role" ADD CONSTRAINT "Role_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attribute" ADD CONSTRAINT "Attribute_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentMethod" ADD CONSTRAINT "PaymentMethod_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

