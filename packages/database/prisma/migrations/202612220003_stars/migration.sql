BEGIN;
CREATE TABLE "StarOrder" (
  "id" UUID PRIMARY KEY,
  "personId" UUID NOT NULL REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "price" INT NOT NULL CHECK ("price" BETWEEN 1 AND 10000),
  "created" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "checkout" TEXT,
  "accepted" TIMESTAMPTZ
);
CREATE UNIQUE INDEX "StarOrder_checkout_key" ON "StarOrder"("checkout");
CREATE INDEX "StarOrder_personId_created_idx" ON "StarOrder"("personId","created");

CREATE TABLE "StarCharge" (
  "id" TEXT PRIMARY KEY,
  "orderId" UUID NOT NULL REFERENCES "StarOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "expires" TIMESTAMPTZ,
  "refunded" BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK ("refunded" OR "expires" IS NOT NULL)
);
CREATE INDEX "StarCharge_orderId_expires_idx" ON "StarCharge"("orderId","expires");
COMMIT;
