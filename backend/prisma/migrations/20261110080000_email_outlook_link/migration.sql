-- Attachments stay in Outlook: the email keeps the link that opens it there and the list of its files.
ALTER TABLE "InboundEmail" ADD COLUMN "webLink" TEXT,
ADD COLUMN "attachments" JSONB;
