-- AlterEnum
ALTER TYPE "EventKind" ADD VALUE 'TEAM_CHANGED';

-- AlterTable
ALTER TABLE "InboundEmail" ADD COLUMN     "recipients" JSONB;

-- AlterTable
ALTER TABLE "OrgUnit" ADD COLUMN     "leadMemberId" INTEGER;

-- AlterTable
ALTER TABLE "TeamMember" ADD COLUMN     "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "orgUnitId" INTEGER;

-- AddForeignKey
ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_leadMemberId_fkey" FOREIGN KEY ("leadMemberId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

