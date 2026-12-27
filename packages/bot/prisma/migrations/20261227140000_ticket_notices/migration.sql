-- CreateEnum
CREATE TYPE "NoticeKind" AS ENUM ('CLOSED', 'REOPENED', 'DEPLOYED');

-- AlterTable
ALTER TABLE "TicketGithubIssue" ADD COLUMN     "closeReason" TEXT,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "TicketNotice" (
    "id" SERIAL NOT NULL,
    "ticketId" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "kind" "NoticeKind" NOT NULL,
    "version" TEXT,
    "confirmedBy" TEXT,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMPTZ(3),
    "skippedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TicketNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TicketNotice_sentAt_skippedAt_availableAt_idx" ON "TicketNotice"("sentAt", "skippedAt", "availableAt");

-- CreateIndex
CREATE UNIQUE INDEX "TicketNotice_ticketId_revision_kind_key" ON "TicketNotice"("ticketId", "revision", "kind");

-- AddForeignKey
ALTER TABLE "TicketNotice" ADD CONSTRAINT "TicketNotice_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "TicketGithubIssue"("ticketId") ON DELETE CASCADE ON UPDATE CASCADE;
