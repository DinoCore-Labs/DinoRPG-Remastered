BEGIN;

-- CreateEnum
CREATE TYPE "TicketType" AS ENUM ('BUG', 'SUGGESTION', 'TRANSLATION', 'ACCOUNT', 'REPORT', 'SECURITY', 'OTHER');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('OPEN', 'CLAIMED', 'WAITING_USER', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "TicketPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "TicketAction" AS ENUM ('CREATED', 'CLAIMED', 'UNASSIGNED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'GITHUB_LINKED', 'GITHUB_UNLINKED', 'CLOSED', 'REOPENED');

-- CreateTable
CREATE TABLE "TicketCategory" (
    "type" "TicketType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "discordCategoryId" TEXT,
    "staffRoleId" TEXT,

    CONSTRAINT "TicketCategory_pkey" PRIMARY KEY ("type")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" SERIAL NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT,
    "authorId" TEXT NOT NULL,
    "assignedToId" TEXT,
    "type" "TicketType" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "TicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "TicketPriority" NOT NULL DEFAULT 'NORMAL',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketHistory" (
    "id" SERIAL NOT NULL,
    "ticketId" INTEGER NOT NULL,
    "actorId" TEXT,
    "action" "TicketAction" NOT NULL,
    "fromStatus" "TicketStatus",
    "toStatus" "TicketStatus",
    "fromPriority" "TicketPriority",
    "toPriority" "TicketPriority",
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketGithubIssue" (
    "ticketId" INTEGER NOT NULL,
    "type" "TicketType" NOT NULL,
    "repository" TEXT NOT NULL,
    "issueNumber" INTEGER NOT NULL,
    "linkedById" TEXT,
    "linkedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketGithubIssue_pkey" PRIMARY KEY ("ticketId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_channelId_key" ON "Ticket"("channelId");

-- CreateIndex
CREATE INDEX "Ticket_guildId_status_createdAt_idx" ON "Ticket"("guildId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Ticket_guildId_authorId_status_idx" ON "Ticket"("guildId", "authorId", "status");

-- CreateIndex
CREATE INDEX "Ticket_guildId_assignedToId_status_idx" ON "Ticket"("guildId", "assignedToId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_id_type_key" ON "Ticket"("id", "type");

-- CreateIndex
CREATE INDEX "TicketHistory_ticketId_createdAt_id_idx" ON "TicketHistory"("ticketId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "TicketGithubIssue_repository_issueNumber_idx" ON "TicketGithubIssue"("repository", "issueNumber");

-- CreateIndex
CREATE UNIQUE INDEX "TicketGithubIssue_ticketId_type_key" ON "TicketGithubIssue"("ticketId", "type");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_type_fkey" FOREIGN KEY ("type") REFERENCES "TicketCategory"("type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TicketHistory" ADD CONSTRAINT "TicketHistory_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketGithubIssue" ADD CONSTRAINT "TicketGithubIssue_ticketId_type_fkey" FOREIGN KEY ("ticketId", "type") REFERENCES "Ticket"("id", "type") ON DELETE CASCADE ON UPDATE RESTRICT;
-- Default categories for the configured Discord server.
INSERT INTO "TicketCategory" ("type") VALUES
    ('BUG'), ('SUGGESTION'), ('TRANSLATION'), ('ACCOUNT'), ('REPORT'), ('SECURITY'), ('OTHER');

ALTER TABLE "Ticket"
    ADD CONSTRAINT "Ticket_title_check" CHECK (length(btrim("title")) > 0),
    ADD CONSTRAINT "Ticket_closedAt_check" CHECK (("status" = 'CLOSED') = ("closedAt" IS NOT NULL));

-- The composite foreign key ensures this is the ticket's actual category.
ALTER TABLE "TicketGithubIssue"
    ADD CONSTRAINT "TicketGithubIssue_type_check" CHECK ("type" IN ('BUG', 'SUGGESTION', 'TRANSLATION')),
    ADD CONSTRAINT "TicketGithubIssue_issueNumber_check" CHECK ("issueNumber" > 0);

COMMIT;
