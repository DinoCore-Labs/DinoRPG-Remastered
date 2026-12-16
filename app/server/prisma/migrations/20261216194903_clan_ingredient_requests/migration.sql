-- CreateEnum
CREATE TYPE "ClanIngredientRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REFUSED', 'CANCELLED');

-- CreateTable
CREATE TABLE "clan_ingredient_requests" (
    "id" SERIAL NOT NULL,
    "memberId" INTEGER NOT NULL,
    "reason" VARCHAR(500),
    "status" "ClanIngredientRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolvedById" UUID,

    CONSTRAINT "clan_ingredient_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clan_ingredient_request_items" (
    "requestId" INTEGER NOT NULL,
    "ingredientId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "clan_ingredient_request_items_pkey" PRIMARY KEY ("requestId","ingredientId")
);

-- CreateIndex
CREATE INDEX "clan_ingredient_requests_memberId_status_idx" ON "clan_ingredient_requests"("memberId", "status");

-- CreateIndex
CREATE INDEX "clan_ingredient_requests_status_createdAt_idx" ON "clan_ingredient_requests"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "clan_ingredient_requests" ADD CONSTRAINT "clan_ingredient_requests_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ClanMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clan_ingredient_request_items" ADD CONSTRAINT "clan_ingredient_request_items_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "clan_ingredient_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
