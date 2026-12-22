BEGIN;
CREATE TABLE "PlanItem" (
  "id" UUID NOT NULL,
  "spaceId" UUID NOT NULL,
  "accountId" UUID NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('lend','borrow','credit','goal','bill')),
  "name" VARCHAR(48) NOT NULL,
  "amount" BIGINT NOT NULL CHECK ("amount" BETWEEN 1 AND 99999999999),
  "installment" BIGINT NOT NULL CHECK ("installment" BETWEEN 0 AND 99999999999),
  "due" VARCHAR(10) NOT NULL,
  "funded" BOOLEAN NOT NULL,
  "created" BIGINT NOT NULL,
  "revision" INTEGER NOT NULL CHECK ("revision" >= 0),
  "archived" BOOLEAN NOT NULL,
  "payments" JSONB NOT NULL CHECK (jsonb_typeof("payments") = 'array'),
  CONSTRAINT "PlanItem_pkey" PRIMARY KEY ("spaceId","id"),
  CONSTRAINT "PlanItem_spaceId_accountId_fkey" FOREIGN KEY ("spaceId","accountId")
    REFERENCES "Account"("spaceId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
COMMIT;
