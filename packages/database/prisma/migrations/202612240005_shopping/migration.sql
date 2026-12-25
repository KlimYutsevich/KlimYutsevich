ALTER TABLE "Space" ADD COLUMN "shopping" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Space" ADD CONSTRAINT "Space_shopping_list" CHECK (
  jsonb_typeof("shopping") = 'array' AND jsonb_array_length("shopping") <= 150
);
