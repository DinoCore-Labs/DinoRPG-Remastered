-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "submissionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_submissionId_key" ON "Ticket"("submissionId");
