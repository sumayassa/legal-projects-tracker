-- Upgrade for tracker databases created before the external-sector change (9 Nov 2026, second upgrade).
-- Lets an external sector have departments under it, for the «مع القطاع» drill-down.
-- Run ONCE, after 2026-11-09-departments.sql. New databases do not need this: db/tracker-test-setup.sql includes it.

SET search_path = public;

-- CreateEnum
CREATE TYPE "SectorLevel" AS ENUM ('SECTOR', 'DEPARTMENT');

-- AlterTable
ALTER TABLE "Sector" ADD COLUMN     "level" "SectorLevel" NOT NULL DEFAULT 'SECTOR',
ADD COLUMN     "parentId" INTEGER,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "Sector" ADD CONSTRAINT "Sector_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Sector"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
VALUES ('163d79be-d9e7-40e2-bb2d-acfdc2bdb00e', '3988e535b49fec62544fc4e265c9ca8a94061fbcd892f18f1b7971ea53161075', now(), '20261109100343_sector_tree', NULL, NULL, now(), 1);
