-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "controlsId" TEXT;

-- AlterTable
ALTER TABLE "TicketGithubIssue" ADD COLUMN     "issueState" TEXT,
ADD COLUMN     "labels" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "GithubSyncJob" (
    "id" SERIAL NOT NULL,
    "delivery" TEXT,
    "issueNumber" INTEGER NOT NULL,
    "ticketId" INTEGER,
    "priority" "TicketPriority",
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "GithubSyncJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GithubSyncJob_delivery_key" ON "GithubSyncJob"("delivery");

-- CreateIndex
CREATE INDEX "GithubSyncJob_completedAt_availableAt_idx" ON "GithubSyncJob"("completedAt", "availableAt");

-- AddForeignKey
ALTER TABLE "GithubSyncJob" ADD CONSTRAINT "GithubSyncJob_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
