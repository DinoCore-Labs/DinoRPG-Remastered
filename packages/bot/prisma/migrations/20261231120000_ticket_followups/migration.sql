-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "followUpSince" TIMESTAMPTZ(3),
ADD COLUMN     "remindedAt" TIMESTAMPTZ(3),
ADD COLUMN     "warnedAt" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "Ticket_guildId_status_followUpSince_idx" ON "Ticket"("guildId", "status", "followUpSince");

-- Give already waiting and resolved tickets the full interval after rollout.
UPDATE "Ticket" SET "followUpSince" = CURRENT_TIMESTAMP
WHERE "status" IN ('WAITING_USER', 'RESOLVED');
