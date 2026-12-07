-- Feedback sent to the IT service desk (ITSD) by email, 7 Dec 2026.
ALTER TABLE "Feedback" ADD COLUMN "itsdStatus" TEXT;
ALTER TABLE "Feedback" ADD COLUMN "itsdAt" TIMESTAMP(3);
ALTER TABLE "Feedback" ADD COLUMN "itsdTo" TEXT;
ALTER TABLE "Feedback" ADD COLUMN "itsdError" TEXT;
