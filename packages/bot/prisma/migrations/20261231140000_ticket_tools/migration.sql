ALTER TYPE "TicketAction" ADD VALUE 'TRANSFERRED';
ALTER TYPE "TicketAction" ADD VALUE 'RECLASSIFIED';
ALTER TABLE "TicketHistory" ADD COLUMN "targetId" TEXT,
ADD COLUMN "fromType" "TicketType", ADD COLUMN "toType" "TicketType";

CREATE TABLE "TicketNote" (
    "id" SERIAL PRIMARY KEY,
    "ticketId" INTEGER NOT NULL REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "type" "TicketType" NOT NULL,
    "actorId" TEXT NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "TicketNote_ticketId_type_id_idx" ON "TicketNote"("ticketId","type","id");
