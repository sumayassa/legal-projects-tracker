-- Chat answers: a 👍/👎 rating from the person who asked (for the agent quality tracker) and suggested follow-up questions (26 Nov 2026).
ALTER TABLE "ChatMessage" ADD COLUMN "rating" SMALLINT;
ALTER TABLE "ChatMessage" ADD COLUMN "ratedAt" TIMESTAMP(3);
ALTER TABLE "ChatMessage" ADD COLUMN "suggestions" JSONB;
