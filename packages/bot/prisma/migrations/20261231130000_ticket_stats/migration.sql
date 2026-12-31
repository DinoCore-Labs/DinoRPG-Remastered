-- Existing tickets may already have replies that were never recorded.
ALTER TABLE "Ticket" ADD COLUMN "trackStaffReply" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "firstReplyAt" TIMESTAMPTZ(3);
ALTER TABLE "Ticket" ALTER COLUMN "trackStaffReply" SET DEFAULT true;
CREATE INDEX "Ticket_guildId_createdAt_idx" ON "Ticket"("guildId", "createdAt");
CREATE INDEX "TicketHistory_createdAt_idx" ON "TicketHistory"("createdAt");
