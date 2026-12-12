-- CreateEnum
CREATE TYPE "AutoPostFrequency" AS ENUM ('DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "AutoPostRunStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "AutoPostSchedule" (
    "id" SERIAL NOT NULL,
    "channelId" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "frequency" "AutoPostFrequency" NOT NULL,
    "daysOfWeek" INTEGER[],
    "times" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "nextDueAt" TIMESTAMP(3),
    "lastRunAt" TIMESTAMP(3),
    "createdBy" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutoPostSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutoPostRun" (
    "id" BIGSERIAL NOT NULL,
    "scheduleId" INTEGER NOT NULL,
    "productId" INTEGER,
    "status" "AutoPostRunStatus" NOT NULL,
    "postId" TEXT,
    "imageUrl" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutoPostRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AutoPostSchedule_active_nextDueAt_idx" ON "AutoPostSchedule"("active", "nextDueAt");

-- CreateIndex
CREATE INDEX "AutoPostRun_scheduleId_createdAt_idx" ON "AutoPostRun"("scheduleId", "createdAt");

-- CreateIndex
CREATE INDEX "AutoPostRun_productId_createdAt_idx" ON "AutoPostRun"("productId", "createdAt");

-- AddForeignKey
ALTER TABLE "AutoPostRun" ADD CONSTRAINT "AutoPostRun_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "AutoPostSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoPostRun" ADD CONSTRAINT "AutoPostRun_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
