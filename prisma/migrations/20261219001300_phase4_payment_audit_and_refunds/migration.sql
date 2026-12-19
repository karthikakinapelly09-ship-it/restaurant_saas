-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "refund_reason" VARCHAR(500),
ADD COLUMN     "refund_reference" VARCHAR(160),
ADD COLUMN     "refunded_at" TIMESTAMP(3),
ADD COLUMN     "refunded_by_staff_id" UUID;

-- CreateTable
CREATE TABLE "payment_audit_logs" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "payment_id" UUID,
    "performed_by_staff_id" UUID,
    "performed_by_role" "StaffRole",
    "attempted_status" "PaymentStatus" NOT NULL,
    "previous_status" "PaymentStatus",
    "new_status" "PaymentStatus",
    "succeeded" BOOLEAN NOT NULL,
    "failure_reason" VARCHAR(300),
    "transaction_reference" VARCHAR(160),
    "refund_reference" VARCHAR(160),
    "note" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_audit_logs_restaurant_id_order_id_created_at_idx" ON "payment_audit_logs"("restaurant_id", "order_id", "created_at");

-- CreateIndex
CREATE INDEX "payment_audit_logs_restaurant_id_created_at_idx" ON "payment_audit_logs"("restaurant_id", "created_at");

-- CreateIndex
CREATE INDEX "payment_audit_logs_payment_id_created_at_idx" ON "payment_audit_logs"("payment_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_restaurant_id_id_key" ON "payments"("restaurant_id", "id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_restaurant_id_refunded_by_staff_id_fkey" FOREIGN KEY ("restaurant_id", "refunded_by_staff_id") REFERENCES "staff"("restaurant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_restaurant_id_order_id_fkey" FOREIGN KEY ("restaurant_id", "order_id") REFERENCES "orders"("restaurant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_restaurant_id_payment_id_fkey" FOREIGN KEY ("restaurant_id", "payment_id") REFERENCES "payments"("restaurant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_restaurant_id_performed_by_staff_id_fkey" FOREIGN KEY ("restaurant_id", "performed_by_staff_id") REFERENCES "staff"("restaurant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
