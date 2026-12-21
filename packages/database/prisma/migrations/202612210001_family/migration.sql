BEGIN;
ALTER TABLE "Membership" ADD COLUMN "nickname" VARCHAR(32);
ALTER TABLE "Space" ADD COLUMN "inviteHash" TEXT, ADD COLUMN "inviteUntil" TIMESTAMPTZ,
  ADD CONSTRAINT "family_only" CHECK (
    ("inviteHash" IS NULL AND "inviteUntil" IS NULL) OR
    ("kind"='family' AND "inviteHash" IS NOT NULL AND "inviteUntil" IS NOT NULL));
CREATE UNIQUE INDEX "Space_inviteHash_key" ON "Space"("inviteHash");
COMMIT;
