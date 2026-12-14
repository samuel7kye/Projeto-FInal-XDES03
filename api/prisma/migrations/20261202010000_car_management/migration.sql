ALTER TABLE "Car" ADD COLUMN "activePlate" TEXT;
ALTER TABLE "Car" ADD COLUMN "color" TEXT;
ALTER TABLE "Car" ADD COLUMN "deletedAt" DATETIME;
UPDATE "Car" SET "activePlate" = "plate";
CREATE UNIQUE INDEX "Car_activePlate_key" ON "Car"("activePlate");
DROP INDEX "Car_plate_key";
