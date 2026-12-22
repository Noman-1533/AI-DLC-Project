-- DropForeignKey
ALTER TABLE "weighingms"."weighing_record" DROP CONSTRAINT "weighing_record_supervisor_id_fkey";

-- AddForeignKey
ALTER TABLE "weighingms"."weighing_record" ADD CONSTRAINT "weighing_record_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "weighingms"."supervisor"("supervisor_id") ON DELETE RESTRICT ON UPDATE CASCADE;
