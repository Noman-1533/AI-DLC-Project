-- AlterEnum
ALTER TYPE "weighingms"."weighing_result" ADD VALUE 'OVERRIDDEN';

-- AlterTable
ALTER TABLE "weighingms"."session_component" ADD COLUMN     "override_requested_at" TIMESTAMPTZ(3),
ADD COLUMN     "override_requested_by" TEXT,
ADD COLUMN     "overshoot_started_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "weighingms"."weighing_record" ADD COLUMN     "override_reason" TEXT,
ADD COLUMN     "supervisor_id" TEXT;

-- CreateTable
CREATE TABLE "weighingms"."supervisor" (
    "supervisor_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pin_hash" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "supervisor_pkey" PRIMARY KEY ("supervisor_id")
);

-- AddForeignKey
ALTER TABLE "weighingms"."weighing_record" ADD CONSTRAINT "weighing_record_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "weighingms"."supervisor"("supervisor_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Bolt 012 (hand-written: Prisma cannot declare a CHECK). An OVERRIDDEN record always names its
-- supervisor and reason; any other record has neither (FR-21, ADR-005). `result::text` avoids using
-- the enum value added above in the same transaction. Keep if migrations are squashed or
-- regenerated - test/insert-only.db.spec.ts fails without it.
ALTER TABLE "weighingms"."weighing_record" ADD CONSTRAINT "weighing_record_override_fields"
  CHECK (("result"::text = 'OVERRIDDEN') = ("supervisor_id" IS NOT NULL AND "override_reason" IS NOT NULL));
