-- AlterTable
ALTER TABLE "ServerRules" ADD COLUMN     "transitionFinishedAt" TIMESTAMPTZ(3),
ADD COLUMN     "transitionStartedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "RulesReminder" (
    "guildId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "claimedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "delivered" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RulesReminder_pkey" PRIMARY KEY ("guildId","memberId")
);
