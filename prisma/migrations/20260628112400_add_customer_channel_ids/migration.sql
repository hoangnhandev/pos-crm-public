-- AlterTable: add nullable channel pairing columns (opaque IDs, not PII)
ALTER TABLE "Customer" ADD COLUMN "facebookPsid" TEXT;
ALTER TABLE "Customer" ADD COLUMN "zaloId" TEXT;

-- CreateIndex (from @unique)
CREATE UNIQUE INDEX "Customer_facebookPsid_key" ON "Customer"("facebookPsid");
CREATE UNIQUE INDEX "Customer_zaloId_key" ON "Customer"("zaloId");

-- CreateIndex (from @@index)
CREATE INDEX "Customer_facebookPsid_idx" ON "Customer"("facebookPsid");
