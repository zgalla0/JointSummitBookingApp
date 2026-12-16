ALTER TABLE "Booking" ADD COLUMN "bookingInfoSentAt" TIMESTAMP(3);

-- Every existing booking already got the confirmation email once, at
-- creation - backfill from createdAt so the admin table doesn't show
-- "Never" for people who simply haven't had it *re*-sent yet.
UPDATE "Booking" SET "bookingInfoSentAt" = "createdAt" WHERE "bookingInfoSentAt" IS NULL;
