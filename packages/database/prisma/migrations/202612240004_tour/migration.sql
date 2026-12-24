-- Existing users can replay from Settings without blocking their next launch.
ALTER TABLE "Person" ADD COLUMN "tourDone" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Person" ALTER COLUMN "tourDone" SET DEFAULT false;
