-- CreateTable
CREATE TABLE "DiscordMember" (
    "id" TEXT NOT NULL,
    "username" TEXT,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 0,
    "messageCount" INTEGER NOT NULL DEFAULT 0,
    "lastXpAt" TIMESTAMPTZ(3),
    "lastMessageAt" TIMESTAMPTZ(3),
    "joinedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscordMember_xp_check" CHECK ("xp" >= 0),
    CONSTRAINT "DiscordMember_level_check" CHECK ("level" >= 0),
    CONSTRAINT "DiscordMember_messageCount_check" CHECK ("messageCount" >= 0),
    CONSTRAINT "DiscordMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiscordMember_xp_id_idx" ON "DiscordMember"("xp" DESC, "id");
