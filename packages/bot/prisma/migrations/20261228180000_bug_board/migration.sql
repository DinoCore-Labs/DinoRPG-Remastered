-- AlterTable
ALTER TABLE "TicketGithubIssue" ADD COLUMN     "issueCreatedAt" TIMESTAMPTZ(3),
ADD COLUMN     "issueTitle" TEXT,
ADD COLUMN     "issueUpdatedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "BugBoard" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "archiveDays" INTEGER NOT NULL DEFAULT 7,

    CONSTRAINT "BugBoard_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "BugCard" (
    "id" SERIAL NOT NULL,
    "guildId" TEXT NOT NULL,
    "issueNumber" INTEGER NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "messageId" TEXT,
    "fingerprint" TEXT,
    "state" TEXT,
    "deployedAt" TIMESTAMPTZ(3),

    CONSTRAINT "BugCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BugMember" (
    "cardId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "following" BOOLEAN NOT NULL DEFAULT false,
    "affected" BOOLEAN NOT NULL DEFAULT false,
    "pending" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "due" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BugMember_pkey" PRIMARY KEY ("cardId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "BugBoard_channelId_key" ON "BugBoard"("channelId");

-- CreateIndex
CREATE UNIQUE INDEX "BugCard_messageId_key" ON "BugCard"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "BugCard_guildId_issueNumber_key" ON "BugCard"("guildId", "issueNumber");

-- CreateIndex
CREATE INDEX "BugMember_pending_due_idx" ON "BugMember"("pending", "due");

-- AddForeignKey
ALTER TABLE "BugCard" ADD CONSTRAINT "BugCard_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "BugBoard"("guildId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BugMember" ADD CONSTRAINT "BugMember_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "BugCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
