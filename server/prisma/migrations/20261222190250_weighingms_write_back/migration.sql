-- CreateEnum
CREATE TYPE "weighingms"."write_back_status" AS ENUM ('PENDING', 'CONFIRMED');

-- AlterTable
ALTER TABLE "weighingms"."weighing_session" ADD COLUMN     "idempotency_key" UUID,
ADD COLUMN     "write_back_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "write_back_confirmed_at" TIMESTAMPTZ(3),
ADD COLUMN     "write_back_last_attempt_at" TIMESTAMPTZ(3),
ADD COLUMN     "write_back_last_error" TEXT,
ADD COLUMN     "write_back_posting_id" TEXT,
ADD COLUMN     "write_back_status" "weighingms"."write_back_status";

-- CreateIndex
CREATE INDEX "weighing_record_batch_id_idx" ON "weighingms"."weighing_record"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "weighing_session_idempotency_key_key" ON "weighingms"."weighing_session"("idempotency_key");


-- Bolt 014 (hand-written: Prisma cannot declare a CHECK). A COMPLETE session always has its
-- completion time, its Idempotency-Key and a write-back status, and only a COMPLETE session has
-- them (ADR-006); a CONFIRMED write-back always has OrgaTEX's receipt. `::text` avoids using the
-- new enum in the same transaction. NOT VALID: checked for every new or changed row; rows from
-- before this bolt (only test helpers could mark a session COMPLETE) are not re-checked. Keep if
-- migrations are squashed or regenerated - test/insert-only.db.spec.ts fails without it.
ALTER TABLE "weighingms"."weighing_session" ADD CONSTRAINT "weighing_session_completion"
  CHECK (
    ("status"::text = 'COMPLETE') = ("completed_at" IS NOT NULL AND "idempotency_key" IS NOT NULL AND "write_back_status" IS NOT NULL)
    AND ("write_back_status"::text IS DISTINCT FROM 'CONFIRMED' OR ("write_back_posting_id" IS NOT NULL AND "write_back_confirmed_at" IS NOT NULL))
  ) NOT VALID;
