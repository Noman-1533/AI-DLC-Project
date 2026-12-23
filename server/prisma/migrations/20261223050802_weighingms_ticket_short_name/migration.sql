-- Bolt 015: short component names for the weighing ticket (plan decision 3), WeighingMS-owned
-- configuration loaded by the seed; components without an entry use the naming rule.

-- CreateTable
CREATE TABLE "weighingms"."ticket_short_name" (
    "dyestuff_code" TEXT NOT NULL,
    "short_name" TEXT NOT NULL,

    CONSTRAINT "ticket_short_name_pkey" PRIMARY KEY ("dyestuff_code")
);

