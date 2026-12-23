ALTER TABLE "Person"
  ADD COLUMN "registered" TIMESTAMPTZ,
  ADD COLUMN "lastActive" TIMESTAMPTZ,
  ADD COLUMN "deletedAt" TIMESTAMPTZ,
  ADD COLUMN "source" VARCHAR(64) NOT NULL DEFAULT 'legacy',
  ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN "inviteCode" UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN "referrerId" UUID REFERENCES "Person"("id") ON DELETE SET NULL,
  ADD COLUMN "botStarted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "remind" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "remindFamily" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "remindHour" INTEGER NOT NULL DEFAULT 9,
  ADD COLUMN "remindLead" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "zone" TEXT NOT NULL DEFAULT 'UTC',
  ADD COLUMN "lastDigest" TEXT,
  ADD COLUMN "delivery" TEXT;
CREATE UNIQUE INDEX "Person_inviteCode_key" ON "Person"("inviteCode");
CREATE INDEX "Person_referrerId_idx" ON "Person"("referrerId");
CREATE INDEX "Person_registered_idx" ON "Person"("registered");
CREATE INDEX "Person_remind_id_idx" ON "Person"("remind","id");
