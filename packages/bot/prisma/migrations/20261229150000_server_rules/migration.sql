-- CreateTable
CREATE TABLE "ServerRules" (
    "guildId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServerRules_pkey" PRIMARY KEY ("guildId","version")
);

-- CreateTable
CREATE TABLE "ServerRulesAcceptance" (
    "guildId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "memberId" TEXT NOT NULL,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL,
    "language" TEXT NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServerRulesAcceptance_pkey" PRIMARY KEY ("guildId","version","memberId","joinedAt")
);

-- CreateIndex
CREATE INDEX "ServerRulesAcceptance_guildId_memberId_joinedAt_idx" ON "ServerRulesAcceptance"("guildId", "memberId", "joinedAt");

-- AddForeignKey
ALTER TABLE "ServerRulesAcceptance" ADD CONSTRAINT "ServerRulesAcceptance_guildId_version_fkey" FOREIGN KEY ("guildId", "version") REFERENCES "ServerRules"("guildId", "version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServerRulesAcceptance" ADD CONSTRAINT "ServerRulesAcceptance_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "DiscordMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
