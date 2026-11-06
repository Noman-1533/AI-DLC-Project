-- CreateEnum
CREATE TYPE "orgatex"."OrgatexLineResult" AS ENUM ('IN_TOLERANCE', 'OVERRIDDEN');

-- CreateTable
CREATE TABLE "orgatex"."consumption_posting" (
    "posting_id" UUID NOT NULL,
    "batch_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "consumption_posting_pkey" PRIMARY KEY ("posting_id")
);

-- CreateTable
CREATE TABLE "orgatex"."consumption_line" (
    "posting_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "dyestuff_code" TEXT NOT NULL,
    "lot_no" TEXT NOT NULL,
    "target_mg" INTEGER NOT NULL,
    "actual_mg" INTEGER NOT NULL,
    "uom" "orgatex"."OrgatexUom" NOT NULL,
    "scale_id" TEXT NOT NULL,
    "result" "orgatex"."OrgatexLineResult" NOT NULL,

    CONSTRAINT "consumption_line_pkey" PRIMARY KEY ("posting_id","seq")
);

-- CreateIndex
CREATE UNIQUE INDEX "consumption_posting_batch_id_idempotency_key_key" ON "orgatex"."consumption_posting"("batch_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "orgatex"."consumption_posting" ADD CONSTRAINT "consumption_posting_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "orgatex"."batch"("batch_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orgatex"."consumption_line" ADD CONSTRAINT "consumption_line_posting_id_fkey" FOREIGN KEY ("posting_id") REFERENCES "orgatex"."consumption_posting"("posting_id") ON DELETE CASCADE ON UPDATE CASCADE;
