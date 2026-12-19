-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "idempotency_hash" VARCHAR(64);
