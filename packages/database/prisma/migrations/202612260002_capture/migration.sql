ALTER TABLE "Person"
  ADD COLUMN "aiConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "shortcutDigest" TEXT,
  ADD COLUMN "shortcutUntil" TIMESTAMPTZ,
  ADD COLUMN "lastShortcut" TIMESTAMPTZ;
CREATE UNIQUE INDEX "Person_shortcutDigest_key" ON "Person"("shortcutDigest");
ALTER TABLE "ChatState" ADD COLUMN "captureId" UUID;
