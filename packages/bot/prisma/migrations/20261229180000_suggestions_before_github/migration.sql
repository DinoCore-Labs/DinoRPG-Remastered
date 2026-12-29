-- AlterTable
ALTER TABLE "SuggestionCard" ADD COLUMN     "ticketId" INTEGER,
ALTER COLUMN "issueNumber" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "SuggestionCard_ticketId_key" ON "SuggestionCard"("ticketId");

-- AddForeignKey
ALTER TABLE "SuggestionCard" ADD CONSTRAINT "SuggestionCard_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
