import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitRapidDispatchSchema1700000000000 implements MigrationInterface {
  name = 'InitRapidDispatchSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "ambulance_type_enum" AS ENUM ('BLS', 'ALS')
    `);
    await queryRunner.query(`
      CREATE TYPE "ambulance_status_enum" AS ENUM ('available', 'busy')
    `);
    await queryRunner.query(`
      CREATE TYPE "booking_priority_enum" AS ENUM ('critical', 'urgent', 'normal')
    `);
    await queryRunner.query(`
      CREATE TYPE "booking_status_enum" AS ENUM (
        'requested',
        'assigned',
        'en_route',
        'at_pickup',
        'to_hospital',
        'completed',
        'cancelled'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "ambulances" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "vehicle_number" varchar(50) NOT NULL,
        "type" "ambulance_type_enum" NOT NULL,
        "latitude" double precision NOT NULL,
        "longitude" double precision NOT NULL,
        "status" "ambulance_status_enum" NOT NULL DEFAULT 'available',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ambulances_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_ambulances_vehicle_number" UNIQUE ("vehicle_number")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "bookings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "patient_name" varchar(100) NOT NULL,
        "phone" varchar(30) NOT NULL,
        "pickup_lat" double precision NOT NULL,
        "pickup_lng" double precision NOT NULL,
        "destination_hospital" varchar(150) NOT NULL,
        "priority" "booking_priority_enum" NOT NULL,
        "status" "booking_status_enum" NOT NULL DEFAULT 'requested',
        "assigned_ambulance_id" uuid,
        "eta_minutes" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_bookings_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_bookings_assigned_ambulance"
          FOREIGN KEY ("assigned_ambulance_id")
          REFERENCES "ambulances"("id")
          ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_bookings_status_priority"
      ON "bookings" ("status", "priority")
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_bookings_active_ambulance"
      ON "bookings" ("assigned_ambulance_id")
      WHERE "assigned_ambulance_id" IS NOT NULL
        AND "status" NOT IN ('completed', 'cancelled')
    `);

    await queryRunner.query(`
      CREATE TABLE "booking_status_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "booking_id" uuid NOT NULL,
        "from_status" "booking_status_enum",
        "to_status" "booking_status_enum" NOT NULL,
        "changed_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_booking_status_history_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_booking_status_history_booking"
          FOREIGN KEY ("booking_id")
          REFERENCES "bookings"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_booking_status_history_booking_changed"
      ON "booking_status_history" ("booking_id", "changed_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_booking_status_history_booking_changed"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "booking_status_history"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "uq_bookings_active_ambulance"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_bookings_status_priority"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "bookings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ambulances"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "booking_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "booking_priority_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "ambulance_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "ambulance_type_enum"`);
  }
}
