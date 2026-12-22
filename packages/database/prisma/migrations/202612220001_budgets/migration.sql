BEGIN;

CREATE TABLE "Budget" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    "currency" CHAR(3) NOT NULL,
    -- Empty category represents the entire month, so uniqueness covers it too.
    "category" VARCHAR(32) NOT NULL,
    "amount" BIGINT NOT NULL CHECK ("amount" BETWEEN 1 AND 99999999999),
    CONSTRAINT "Budget_pkey" PRIMARY KEY ("spaceId", "id"),
    CONSTRAINT "Budget_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Budget_spaceId_month_currency_category_key"
    ON "Budget" ("spaceId", "month", "currency", "category");

COMMIT;
