-- Bolt 014: audit events written in one transaction share `at`; recorded_order keeps their
-- insertion order so the trail is chronological. Adding a column rewrites the table without
-- firing row triggers, so the insert-only guard (ADR-004) is not involved.

-- DropIndex
DROP INDEX "weighingms"."audit_event_session_id_at_idx";

-- AlterTable
ALTER TABLE "weighingms"."audit_event" ADD COLUMN     "recorded_order" BIGSERIAL NOT NULL;

-- CreateIndex
CREATE INDEX "audit_event_session_id_at_recorded_order_idx" ON "weighingms"."audit_event"("session_id", "at", "recorded_order");

