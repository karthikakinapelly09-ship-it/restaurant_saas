-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "idempotency_key" VARCHAR(128);

-- CreateIndex
CREATE UNIQUE INDEX "orders_restaurant_id_idempotency_key_key" ON "orders"("restaurant_id", "idempotency_key");
