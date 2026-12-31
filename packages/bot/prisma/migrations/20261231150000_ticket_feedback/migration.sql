ALTER TABLE "Ticket" ADD COLUMN "closedAfterResolution" BOOLEAN NOT NULL DEFAULT false;

-- Only the most recent closure matters after a reopen.
UPDATE "Ticket" t SET "closedAfterResolution" = true
WHERE t.status = 'CLOSED' AND (
    SELECT h."fromStatus" FROM "TicketHistory" h
    WHERE h."ticketId" = t.id AND h.action = 'CLOSED'
    ORDER BY h."createdAt" DESC, h.id DESC LIMIT 1
) = 'RESOLVED';

CREATE TABLE "TicketFeedback" (
    "ticketId" INTEGER PRIMARY KEY REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "type" "TicketType" NOT NULL,
    "moderatorId" TEXT,
    "rating" SMALLINT NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
    "comment" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "TicketFeedback_type_createdAt_idx" ON "TicketFeedback"("type", "createdAt");
