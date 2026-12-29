-- CreateEnum
CREATE TYPE "SuggestionPhase" AS ENUM ('VOTING', 'REVIEW', 'ACCEPTED', 'DEVELOPMENT', 'DEFERRED', 'DECLINED');

-- CreateTable
CREATE TABLE "SuggestionBoard" (
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,

    CONSTRAINT "SuggestionBoard_pkey" PRIMARY KEY ("guildId")
);

-- CreateTable
CREATE TABLE "SuggestionCard" (
    "id" SERIAL NOT NULL,
    "guildId" TEXT NOT NULL,
    "issueNumber" INTEGER NOT NULL,
    "messageId" TEXT,
    "threadId" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "phase" "SuggestionPhase" NOT NULL DEFAULT 'VOTING',
    "reply" VARCHAR(900),
    "state" TEXT,
    "fingerprint" TEXT,

    CONSTRAINT "SuggestionCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuggestionMember" (
    "cardId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "inFavor" BOOLEAN,
    "following" BOOLEAN NOT NULL DEFAULT false,
    "pending" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "due" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuggestionMember_pkey" PRIMARY KEY ("cardId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "SuggestionBoard_channelId_key" ON "SuggestionBoard"("channelId");

-- CreateIndex
CREATE UNIQUE INDEX "SuggestionCard_messageId_key" ON "SuggestionCard"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "SuggestionCard_threadId_key" ON "SuggestionCard"("threadId");

-- CreateIndex
CREATE UNIQUE INDEX "SuggestionCard_guildId_issueNumber_key" ON "SuggestionCard"("guildId", "issueNumber");

-- CreateIndex
CREATE INDEX "SuggestionMember_cardId_inFavor_idx" ON "SuggestionMember"("cardId", "inFavor");

-- CreateIndex
CREATE INDEX "SuggestionMember_pending_due_idx" ON "SuggestionMember"("pending", "due");

-- AddForeignKey
ALTER TABLE "SuggestionCard" ADD CONSTRAINT "SuggestionCard_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "SuggestionBoard"("guildId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuggestionMember" ADD CONSTRAINT "SuggestionMember_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "SuggestionCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
