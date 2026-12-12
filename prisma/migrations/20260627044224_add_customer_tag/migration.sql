-- CreateEnum
CREATE TYPE "CustomerTag" AS ENUM ('VIP', 'THUONG', 'LE');

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "tag" "CustomerTag" NOT NULL DEFAULT 'THUONG';
