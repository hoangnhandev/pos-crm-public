-- CreateEnum
CREATE TYPE "OrderSource" AS ENUM ('POS', 'WEB');

-- AlterEnum: add NEW status before PROCESSING
ALTER TYPE "OrderStatus" ADD VALUE 'NEW';

-- AlterTable: make createdBy nullable (WEB orders have no staff actor)
ALTER TABLE "Order" ALTER COLUMN "createdBy" DROP NOT NULL;

-- AlterTable: add source, webRequestId, delivery snapshot fields
ALTER TABLE "Order" ADD COLUMN "source" "OrderSource" NOT NULL DEFAULT 'POS';
ALTER TABLE "Order" ADD COLUMN "webRequestId" TEXT;
ALTER TABLE "Order" ADD COLUMN "recipientName" TEXT;
ALTER TABLE "Order" ADD COLUMN "recipientPhone" TEXT;
ALTER TABLE "Order" ADD COLUMN "deliveryAddress" TEXT;

-- CreateIndex (from @unique)
CREATE UNIQUE INDEX "Order_webRequestId_key" ON "Order"("webRequestId");

-- CreateTable
CREATE TABLE "OrderSequence" (
    "id" SERIAL NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT 'DH',
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderSequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (from @unique)
CREATE UNIQUE INDEX "OrderSequence_prefix_key" ON "OrderSequence"("prefix");

-- Init OrderSequence from existing sequential-format order codes only (DH-<digits>).
-- Non-numeric/legacy fallback codes (e.g. old Date.now() fallback) are excluded from
-- the MAX() computation so they cannot inflate/overflow the Int sequence; those rows
-- remain valid unique history, just not counted for nextNumber.
INSERT INTO "OrderSequence" ("prefix", "nextNumber", "updatedAt")
SELECT 'DH', COALESCE(MAX(CAST(SUBSTRING(code FROM 4) AS INT)), 0) + 1, NOW()
FROM "Order"
WHERE code ~ '^DH-[0-9]{1,9}$';

-- Defensive: guarantee a sequence row exists even if the table above matched 0 rows
-- (e.g. fresh DB with zero orders yet, or all existing codes non-sequential).
INSERT INTO "OrderSequence" ("prefix", "nextNumber", "updatedAt")
SELECT 'DH', 1, NOW()
WHERE NOT EXISTS (SELECT 1 FROM "OrderSequence" WHERE "prefix" = 'DH');

-- CHECK: source <-> createdBy invariant (WEB has no staff actor, POS always does)
ALTER TABLE "Order" ADD CONSTRAINT "order_source_createdby_ck"
  CHECK (
    (source = 'WEB' AND "createdBy" IS NULL)
    OR (source = 'POS' AND "createdBy" IS NOT NULL)
  );

-- CHECK: source <-> webRequestId invariant (idempotency key only for WEB)
ALTER TABLE "Order" ADD CONSTRAINT "order_source_requestid_ck"
  CHECK (
    (source = 'WEB' AND "webRequestId" IS NOT NULL)
    OR (source = 'POS' AND "webRequestId" IS NULL)
  );

-- CHECK: WEB orders must carry a delivery contact snapshot
ALTER TABLE "Order" ADD CONSTRAINT "order_web_contact_ck"
  CHECK (
    source != 'WEB'
    OR ("recipientName" IS NOT NULL AND "recipientPhone" IS NOT NULL)
  );
