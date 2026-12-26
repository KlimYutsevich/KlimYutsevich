ALTER TABLE "Person"
  ADD COLUMN "daily" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lastDaily" TEXT;
CREATE INDEX "Person_daily_id_idx" ON "Person"("daily","id");
