-- CreateEnum
CREATE TYPE "WaiterRequestStatus" AS ENUM ('PENDING', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateTable
CREATE TABLE "waiter_requests" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "table_id" UUID NOT NULL,
    "status" "WaiterRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),
    "acknowledged_by_staff_id" UUID,
    "resolved_by_staff_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "waiter_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "waiter_requests_restaurant_id_idx" ON "waiter_requests"("restaurant_id");

-- CreateIndex
CREATE INDEX "waiter_requests_restaurant_id_status_idx" ON "waiter_requests"("restaurant_id", "status");

-- CreateIndex
CREATE INDEX "waiter_requests_restaurant_id_table_id_status_idx" ON "waiter_requests"("restaurant_id", "table_id", "status");

-- CreateIndex
CREATE INDEX "waiter_requests_restaurant_id_requested_at_idx" ON "waiter_requests"("restaurant_id", "requested_at");

-- CreateIndex
CREATE UNIQUE INDEX "waiter_requests_restaurant_id_id_key" ON "waiter_requests"("restaurant_id", "id");

-- AddForeignKey
ALTER TABLE "waiter_requests" ADD CONSTRAINT "waiter_requests_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waiter_requests" ADD CONSTRAINT "waiter_requests_restaurant_id_table_id_fkey" FOREIGN KEY ("restaurant_id", "table_id") REFERENCES "tables"("restaurant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waiter_requests" ADD CONSTRAINT "waiter_requests_restaurant_id_acknowledged_by_staff_id_fkey" FOREIGN KEY ("restaurant_id", "acknowledged_by_staff_id") REFERENCES "staff"("restaurant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waiter_requests" ADD CONSTRAINT "waiter_requests_restaurant_id_resolved_by_staff_id_fkey" FOREIGN KEY ("restaurant_id", "resolved_by_staff_id") REFERENCES "staff"("restaurant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce at most one active waiter request (PENDING or ACKNOWLEDGED) per table
CREATE UNIQUE INDEX "waiter_requests_active_table_unique" ON "waiter_requests"("restaurant_id", "table_id") WHERE "status" IN ('PENDING', 'ACKNOWLEDGED');
