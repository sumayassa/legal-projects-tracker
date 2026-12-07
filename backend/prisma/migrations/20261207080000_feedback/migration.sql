-- In-app feedback from testers («إرسال ملاحظة», «ملاحظات الاختبار»), 7 Dec 2026.
CREATE TABLE "Feedback" (
    "id" SERIAL NOT NULL,
    "author" TEXT NOT NULL,
    "userId" INTEGER,
    "kind" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "page" TEXT NOT NULL,
    "url" TEXT,
    "projectRef" TEXT,
    "checkNo" INTEGER,
    "comment" TEXT NOT NULL,
    "screenshot" BYTEA,
    "screenshotType" TEXT,
    "reply" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Feedback_status_createdAt_idx" ON "Feedback"("status", "createdAt");
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
