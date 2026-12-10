CREATE TYPE "BookingStatus" AS ENUM ('new', 'in_progress', 'waiting_payment', 'confirmed', 'cancelled');
CREATE TYPE "PaymentStatus" AS ENUM ('unpaid', 'paid', 'refund_pending', 'refunded');

ALTER TABLE "Event" ADD COLUMN "figurineStock" JSONB NOT NULL
  DEFAULT '{"hagrid":2,"dumbledore":3,"malfoy":7,"ron":8,"hermione":4,"harry":7}';

ALTER TABLE "Order"
  ADD COLUMN "bookingStatus" "BookingStatus" NOT NULL DEFAULT 'new',
  ADD COLUMN "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'unpaid',
  ADD COLUMN "telegramUsername" TEXT,
  ADD COLUMN "telegramChatId" TEXT,
  ADD COLUMN "telegramMessageId" INTEGER,
  ADD COLUMN "cancelReason" TEXT,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
  ALTER COLUMN "status" DROP NOT NULL,
  ALTER COLUMN "status" DROP DEFAULT;

UPDATE "Order" AS o
SET "bookingStatus" = CASE
    WHEN o."status" = 'paid' THEN 'confirmed'::"BookingStatus"
    WHEN o."status" = 'pending' AND o."expiresAt" > CURRENT_TIMESTAMP
      AND (e."startsAt" IS NULL OR e."startsAt" > CURRENT_TIMESTAMP) THEN 'new'::"BookingStatus"
    ELSE 'cancelled'::"BookingStatus"
  END,
  "paymentStatus" = CASE
    WHEN o."status" = 'paid' THEN 'paid'::"PaymentStatus"
    WHEN o."status" = 'refunded' THEN 'refunded'::"PaymentStatus"
    ELSE 'unpaid'::"PaymentStatus"
  END,
  "cancelReason" = CASE
    WHEN o."status" = 'verification' OR (o."status" = 'expired' AND o."latePaymentReported") THEN 'legacy_review'
    WHEN o."status" = 'expired' OR (o."status" = 'pending'
      AND (o."expiresAt" <= CURRENT_TIMESTAMP OR e."startsAt" <= CURRENT_TIMESTAMP)) THEN 'expired'
    WHEN o."status" IN ('cancelled', 'refunded') THEN 'organizer'
    ELSE NULL
  END,
  "expiresAt" = CASE WHEN o."status" = 'pending' THEN LEAST(o."expiresAt", e."startsAt") ELSE o."expiresAt" END
FROM "Event" e
WHERE e."id" = o."eventId";

-- Old payment/report notifications are not Telegram cards and must never be resent as such.
ALTER TABLE "Notification" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ALTER COLUMN "referenceHash" DROP NOT NULL;
ALTER TABLE "Refund" ALTER COLUMN "referenceHash" DROP NOT NULL;

ALTER TABLE "Order" DROP CONSTRAINT attendance_paid_only;
ALTER TABLE "Order"
  ADD CONSTRAINT attendance_confirmed_only CHECK ("arrived" = 0 OR ("bookingStatus" = 'confirmed' AND "paymentStatus" = 'paid')),
  ADD CONSTRAINT booking_payment_consistency CHECK (
    ("bookingStatus" = 'confirmed' AND "paymentStatus" = 'paid')
    OR ("bookingStatus" IN ('new', 'in_progress', 'waiting_payment') AND "paymentStatus" IN ('unpaid', 'paid'))
    OR ("bookingStatus" = 'cancelled' AND "paymentStatus" IN ('unpaid', 'refund_pending', 'refunded'))
  );
DROP INDEX IF EXISTS "Order_eventId_status_expiresAt_idx";
CREATE INDEX "Order_eventId_bookingStatus_expiresAt_idx" ON "Order" ("eventId", "bookingStatus", "expiresAt");
CREATE INDEX "Order_eventId_phone_idx" ON "Order" ("eventId", "phone");
