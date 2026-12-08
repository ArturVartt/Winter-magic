ALTER TABLE "Event" ADD CONSTRAINT event_positive_values CHECK (capacity > 0 AND "priceRub" > 0 AND "reservationMinutes" > 0);
ALTER TABLE "Order" ADD CONSTRAINT order_positive_values CHECK (quantity > 0 AND "amountRub" > 0);
ALTER TABLE "Order" ADD CONSTRAINT attendance_bounds CHECK (arrived >= 0 AND arrived <= quantity);
ALTER TABLE "Order" ADD CONSTRAINT attendance_paid_only CHECK (arrived = 0 OR status = 'paid');
