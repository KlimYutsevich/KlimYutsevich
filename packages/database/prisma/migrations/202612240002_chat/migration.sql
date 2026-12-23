CREATE TABLE "ChatState" (
  "personId" UUID PRIMARY KEY REFERENCES "Person"("id") ON DELETE CASCADE,
  "lastMessage" BIGINT NOT NULL,
  "draft" JSONB,
  "expires" TIMESTAMPTZ
);
CREATE INDEX "ChatState_expires_idx" ON "ChatState"("expires");
