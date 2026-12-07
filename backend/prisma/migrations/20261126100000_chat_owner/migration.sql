-- Each chat conversation belongs to one user (26 Nov 2026).
ALTER TABLE "ChatConversation" ADD COLUMN "userId" INTEGER;
UPDATE "ChatConversation" c SET "userId" = u.id FROM "User" u WHERE lower(u.email) = lower(c.owner);
CREATE INDEX "ChatConversation_userId_updatedAt_idx" ON "ChatConversation"("userId", "updatedAt");
ALTER TABLE "ChatConversation" ADD CONSTRAINT "ChatConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
