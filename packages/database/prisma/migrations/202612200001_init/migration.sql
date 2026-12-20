BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "SpaceKind" AS ENUM ('personal', 'family');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('owner', 'member');

-- CreateTable
CREATE TABLE "Person" (
    "id" UUID NOT NULL,
    "telegramId" TEXT NOT NULL,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "digest" TEXT NOT NULL,
    "personId" UUID NOT NULL,
    "expires" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "Space" (
    "id" UUID NOT NULL,
    "kind" "SpaceKind" NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Space_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "personId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "kind" "SpaceKind" NOT NULL,
    "role" "Role" NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("personId","spaceId")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "name" VARCHAR(32) NOT NULL,
    "kind" TEXT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "opening" BIGINT NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("spaceId","id")
);

-- CreateTable
CREATE TABLE "Label" (
    "spaceId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" VARCHAR(32) NOT NULL,

    CONSTRAINT "Label_pkey" PRIMARY KEY ("spaceId","kind","name")
);

-- CreateTable
CREATE TABLE "Operation" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "targetId" UUID,
    "category" VARCHAR(32) NOT NULL,
    "note" VARCHAR(120),
    "amount" BIGINT NOT NULL,
    "received" BIGINT,
    "occurredAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Operation_pkey" PRIMARY KEY ("spaceId","id")
);

-- CreateTable
CREATE TABLE "Mutation" (
    "requestId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Mutation_pkey" PRIMARY KEY ("spaceId","actorId","requestId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Person_telegramId_key" ON "Person"("telegramId");

-- CreateIndex
CREATE INDEX "Session_expires_idx" ON "Session"("expires");

-- CreateIndex
CREATE UNIQUE INDEX "Space_id_kind_key" ON "Space"("id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_personId_kind_key" ON "Membership"("personId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Account_spaceId_name_key" ON "Account"("spaceId", "name");

-- CreateIndex
CREATE INDEX "Operation_spaceId_occurredAt_idx" ON "Operation"("spaceId", "occurredAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_spaceId_kind_fkey" FOREIGN KEY ("spaceId", "kind") REFERENCES "Space"("id", "kind") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Label" ADD CONSTRAINT "Label_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_spaceId_accountId_fkey" FOREIGN KEY ("spaceId", "accountId") REFERENCES "Account"("spaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Operation" ADD CONSTRAINT "Operation_spaceId_targetId_fkey" FOREIGN KEY ("spaceId", "targetId") REFERENCES "Account"("spaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mutation" ADD CONSTRAINT "Mutation_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mutation" ADD CONSTRAINT "Mutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Operation" ADD CONSTRAINT "amount_bounds"
  CHECK ("amount" <> 0 AND "amount" BETWEEN -99999999999 AND 99999999999);
ALTER TABLE "Operation" ADD CONSTRAINT "transfer_legs" CHECK (
  ("targetId" IS NULL AND "received" IS NULL AND "category" <> 'Перевод')
  OR ("targetId" IS NOT NULL AND "targetId" <> "accountId" AND "amount" < 0
    AND "category" = 'Перевод' AND ("received" IS NULL OR "received" BETWEEN 1 AND 99999999999))
);
ALTER TABLE "Account" ADD CONSTRAINT "opening_bounds"
  CHECK ("opening" BETWEEN -99999999999 AND 99999999999);
CREATE UNIQUE INDEX "one_owner" ON "Membership"("spaceId") WHERE "role"='owner';
COMMIT;
