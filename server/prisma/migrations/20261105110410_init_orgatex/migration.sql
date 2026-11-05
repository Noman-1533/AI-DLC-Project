-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "orgatex";

-- CreateEnum
CREATE TYPE "orgatex"."OrgatexBatchStatus" AS ENUM ('QUEUED', 'RELEASED', 'WEIGHING', 'WEIGHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "orgatex"."OrgatexUom" AS ENUM ('g', 'kg');

-- CreateTable
CREATE TABLE "orgatex"."batch" (
    "batch_id" TEXT NOT NULL,
    "order_no" TEXT NOT NULL,
    "machine" TEXT NOT NULL,
    "fabric" TEXT NOT NULL,
    "fabric_weight_mg" INTEGER NOT NULL,
    "shade" TEXT NOT NULL,
    "status" "orgatex"."OrgatexBatchStatus" NOT NULL,
    "station_id" TEXT NOT NULL,
    "queue_position" INTEGER NOT NULL,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "batch_pkey" PRIMARY KEY ("batch_id")
);

-- CreateTable
CREATE TABLE "orgatex"."recipe_component" (
    "batch_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "dyestuff_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "colour" TEXT NOT NULL,
    "target_mg" INTEGER NOT NULL,
    "tolerance_mg" INTEGER NOT NULL,
    "uom" "orgatex"."OrgatexUom" NOT NULL,
    "lot_no" TEXT NOT NULL,

    CONSTRAINT "recipe_component_pkey" PRIMARY KEY ("batch_id","seq")
);

-- CreateIndex
CREATE INDEX "batch_station_id_queue_position_idx" ON "orgatex"."batch"("station_id", "queue_position");

-- AddForeignKey
ALTER TABLE "orgatex"."recipe_component" ADD CONSTRAINT "recipe_component_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "orgatex"."batch"("batch_id") ON DELETE CASCADE ON UPDATE CASCADE;
