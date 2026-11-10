-- CreateEnum
CREATE TYPE "weighingms"."SessionStatus" AS ENUM ('ACTIVE', 'COMPLETE');

-- CreateEnum
CREATE TYPE "weighingms"."ComponentState" AS ENUM ('PENDING', 'ACTIVE', 'CONFIRMED');

-- CreateTable
CREATE TABLE "weighingms"."operator" (
    "operator_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shift" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "operator_pkey" PRIMARY KEY ("operator_id")
);

-- CreateTable
CREATE TABLE "weighingms"."weighing_session" (
    "session_id" UUID NOT NULL,
    "batch_id" TEXT NOT NULL,
    "operator_id" TEXT NOT NULL,
    "status" "weighingms"."SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "order_no" TEXT NOT NULL,
    "machine" TEXT NOT NULL,
    "shade" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weighing_session_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "weighingms"."session_component" (
    "session_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "dyestuff_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "uom" TEXT NOT NULL,
    "lot_no" TEXT NOT NULL,
    "container_id" TEXT,
    "tare_mg" INTEGER,
    "target_mg" INTEGER NOT NULL,
    "tolerance_mg" INTEGER NOT NULL,
    "scale_id" TEXT NOT NULL,
    "state" "weighingms"."ComponentState" NOT NULL,

    CONSTRAINT "session_component_pkey" PRIMARY KEY ("session_id","seq")
);

-- CreateTable
CREATE TABLE "weighingms"."audit_event" (
    "event_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "operator_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("event_id")
);

-- CreateIndex
CREATE INDEX "weighing_session_batch_id_idx" ON "weighingms"."weighing_session"("batch_id");

-- CreateIndex
CREATE INDEX "audit_event_session_id_at_idx" ON "weighingms"."audit_event"("session_id", "at");

-- AddForeignKey
ALTER TABLE "weighingms"."weighing_session" ADD CONSTRAINT "weighing_session_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "weighingms"."operator"("operator_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weighingms"."session_component" ADD CONSTRAINT "session_component_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "weighingms"."weighing_session"("session_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weighingms"."audit_event" ADD CONSTRAINT "audit_event_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "weighingms"."weighing_session"("session_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ADR-002 (hand-written: Prisma cannot declare a partial index). At most ONE ACTIVE session per
-- batch, under any concurrency; COMPLETE sessions are not restricted. Keep this statement if the
-- migrations are ever squashed or regenerated - test/weighing-session.db.spec.ts fails without it.
CREATE UNIQUE INDEX "weighing_session_one_active_per_batch" ON "weighingms"."weighing_session"("batch_id") WHERE "status" = 'ACTIVE';
