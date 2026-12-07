-- AlterTable
ALTER TABLE "InboundEmail" ADD COLUMN     "attachmentText" TEXT,
ADD COLUMN     "chain" JSONB,
ADD COLUMN     "pdfReview" TEXT,
ADD COLUMN     "pdfReviewAt" TIMESTAMP(3),
ADD COLUMN     "pdfReviewBy" TEXT,
ADD COLUMN     "readCheck" JSONB;

-- CreateTable
CREATE TABLE "MailboxRole" (
    "id" SERIAL NOT NULL,
    "address" TEXT NOT NULL,
    "names" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "role" TEXT NOT NULL,
    "orgUnitCode" TEXT,
    "typeCode" TEXT,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "MailboxRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassificationRule" (
    "id" SERIAL NOT NULL,
    "phrase" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "scope" TEXT NOT NULL DEFAULT 'ANY',
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ClassificationRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MailboxRole_address_key" ON "MailboxRole"("address");

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationRule_phrase_target_value_scope_key" ON "ClassificationRule"("phrase", "target", "value", "scope");

