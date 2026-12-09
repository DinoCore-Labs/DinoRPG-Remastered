-- AlterEnum
ALTER TYPE "MoneyType" ADD VALUE 'DEMON_TICKET';

-- CreateTable
CREATE TABLE "user_demon_shop" (
    "id" SERIAL NOT NULL,
    "raceId" INTEGER NOT NULL,
    "display" VARCHAR NOT NULL,
    "seed" UUID NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 10,
    "maxLife" INTEGER NOT NULL DEFAULT 100,
    "nbrUpFire" INTEGER NOT NULL,
    "nbrUpWood" INTEGER NOT NULL,
    "nbrUpWater" INTEGER NOT NULL,
    "nbrUpLightning" INTEGER NOT NULL,
    "nbrUpAir" INTEGER NOT NULL,
    "nextUpElementId" INTEGER NOT NULL,
    "nextUpAltElementId" INTEGER NOT NULL,
    "skills" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "unlockableSkills" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "levelUpHistory" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" UUID NOT NULL,

    CONSTRAINT "user_demon_shop_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_demon_shop_userId_idx" ON "user_demon_shop"("userId");

-- AddForeignKey
ALTER TABLE "user_demon_shop" ADD CONSTRAINT "user_demon_shop_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
