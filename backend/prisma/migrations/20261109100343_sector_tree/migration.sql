-- CreateEnum
CREATE TYPE "SectorLevel" AS ENUM ('SECTOR', 'DEPARTMENT');

-- AlterTable
ALTER TABLE "Sector" ADD COLUMN     "level" "SectorLevel" NOT NULL DEFAULT 'SECTOR',
ADD COLUMN     "parentId" INTEGER,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "Sector" ADD CONSTRAINT "Sector_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Sector"("id") ON DELETE SET NULL ON UPDATE CASCADE;
