-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "weighingms";

-- CreateEnum
CREATE TYPE "weighingms"."ScaleClass" AS ENUM ('precision', 'floor');

-- CreateTable
CREATE TABLE "weighingms"."container" (
    "container_id" TEXT NOT NULL,
    "tare_mg" INTEGER NOT NULL,
    "scale_class" "weighingms"."ScaleClass" NOT NULL,

    CONSTRAINT "container_pkey" PRIMARY KEY ("container_id")
);

-- CreateTable
CREATE TABLE "weighingms"."container_assignment" (
    "batch_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "container_id" TEXT NOT NULL,

    CONSTRAINT "container_assignment_pkey" PRIMARY KEY ("batch_id","seq")
);

-- AddForeignKey
ALTER TABLE "weighingms"."container_assignment" ADD CONSTRAINT "container_assignment_container_id_fkey" FOREIGN KEY ("container_id") REFERENCES "weighingms"."container"("container_id") ON DELETE RESTRICT ON UPDATE CASCADE;
