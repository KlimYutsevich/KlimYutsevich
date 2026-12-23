ALTER TABLE "StarOrder"
  ADD COLUMN "termsUrl" TEXT,
  ADD COLUMN "canceled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "StarCharge"
  ADD COLUMN "reference" UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN "first" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE UNIQUE INDEX "StarCharge_reference_key" ON "StarCharge"("reference");
CREATE INDEX "StarCharge_receivedAt_idx" ON "StarCharge"("receivedAt");
