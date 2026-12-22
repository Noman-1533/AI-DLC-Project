-- CreateEnum
CREATE TYPE "weighingms"."component_verification" AS ENUM ('UNVERIFIED', 'VERIFIED', 'MISMATCH');

-- CreateEnum
CREATE TYPE "weighingms"."weighing_result" AS ENUM ('IN_TOLERANCE');

-- AlterTable
ALTER TABLE "weighingms"."session_component" ADD COLUMN     "actual_mg" INTEGER,
ADD COLUMN     "colour" TEXT,
ADD COLUMN     "confirmed_at" TIMESTAMPTZ(3),
ADD COLUMN     "scanned_code" TEXT,
ADD COLUMN     "verification" "weighingms"."component_verification" NOT NULL DEFAULT 'UNVERIFIED',
ADD COLUMN     "verified_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "weighingms"."weighing_record" (
    "record_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "batch_id" TEXT NOT NULL,
    "dyestuff_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lot_no" TEXT NOT NULL,
    "container_id" TEXT NOT NULL,
    "tare_mg" INTEGER NOT NULL,
    "scale_id" TEXT NOT NULL,
    "actual_mg" INTEGER NOT NULL,
    "target_mg" INTEGER NOT NULL,
    "tol_min_mg" INTEGER NOT NULL,
    "tol_max_mg" INTEGER NOT NULL,
    "result" "weighingms"."weighing_result" NOT NULL,
    "stable" BOOLEAN NOT NULL,
    "operator_id" TEXT NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weighing_record_pkey" PRIMARY KEY ("record_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "weighing_record_session_id_seq_key" ON "weighingms"."weighing_record"("session_id", "seq");

-- AddForeignKey
ALTER TABLE "weighingms"."weighing_record" ADD CONSTRAINT "weighing_record_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "weighingms"."weighing_session"("session_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weighingms"."weighing_record" ADD CONSTRAINT "weighing_record_session_id_seq_fkey" FOREIGN KEY ("session_id", "seq") REFERENCES "weighingms"."session_component"("session_id", "seq") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weighingms"."weighing_record" ADD CONSTRAINT "weighing_record_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "weighingms"."operator"("operator_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ADR-004 (hand-written: Prisma cannot declare an insert-only table). Weighing records and audit
-- events are never updated or deleted (FR-13 AC5, NFR-7): any UPDATE or DELETE, including one
-- cascaded from a deleted session, fails with "insert-only table: <table>". TRUNCATE does not fire
-- row triggers (test clean-up). Keep these statements if the migrations are ever squashed or
-- regenerated - test/insert-only.db.spec.ts fails without them. Later insert-only tables attach
-- the same function.
CREATE FUNCTION "weighingms"."refuse_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'insert-only table: %', TG_TABLE_NAME USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER "weighing_record_insert_only"
BEFORE UPDATE OR DELETE ON "weighingms"."weighing_record"
FOR EACH ROW EXECUTE FUNCTION "weighingms"."refuse_change"();

CREATE TRIGGER "audit_event_insert_only"
BEFORE UPDATE OR DELETE ON "weighingms"."audit_event"
FOR EACH ROW EXECUTE FUNCTION "weighingms"."refuse_change"();
