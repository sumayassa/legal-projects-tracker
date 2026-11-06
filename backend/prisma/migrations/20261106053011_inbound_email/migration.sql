-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('APPLIED', 'PENDING_REVIEW', 'IGNORED', 'FAILED', 'DISMISSED');

-- CreateTable
CREATE TABLE "InboundEmail" (
    "id" SERIAL NOT NULL,
    "messageId" TEXT NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "bodyText" TEXT,
    "model" TEXT,
    "extraction" JSONB,
    "finalExtraction" JSONB,
    "edited" BOOLEAN NOT NULL DEFAULT false,
    "confidence" DOUBLE PRECISION,
    "intent" TEXT,
    "status" "EmailStatus" NOT NULL,
    "reason" TEXT,
    "projectId" INTEGER,
    "reviewedById" INTEGER,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InboundEmail_messageId_key" ON "InboundEmail"("messageId");

-- CreateIndex
CREATE INDEX "InboundEmail_status_createdAt_idx" ON "InboundEmail"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "InboundEmail" ADD CONSTRAINT "InboundEmail_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundEmail" ADD CONSTRAINT "InboundEmail_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
