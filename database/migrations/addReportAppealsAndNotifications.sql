BEGIN;

ALTER TABLE "Report" ADD COLUMN "removal_scheduled_at" timestamptz;

CREATE TYPE "report_appeal_type" AS ENUM (
  'UNJUST',
  'MISTAKE'
);

CREATE TYPE "report_appeal_status" AS ENUM (
  'PENDING',
  'ACCEPTED',
  'REJECTED'
);

CREATE TYPE "user_notification_type" AS ENUM (
  'REMOVAL_SCHEDULED'
);

CREATE TABLE "ReportAppeals" (
  "id_appeal" uuid PRIMARY KEY,
  "id_report" uuid NOT NULL UNIQUE,
  "id_user" uuid NOT NULL,
  "appeal_type" report_appeal_type NOT NULL,
  "message" text NOT NULL,
  "status" report_appeal_status NOT NULL DEFAULT 'PENDING',
  "id_reviewed_by" uuid,
  "review_comment" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "reviewed_at" timestamptz,
  CONSTRAINT "chk_report_appeal_message" CHECK (
    btrim("message") <> '' AND char_length("message") <= 1000
  ),
  CONSTRAINT "chk_report_appeal_review" CHECK (
    ("status" = 'PENDING'
      AND "id_reviewed_by" IS NULL
      AND "reviewed_at" IS NULL)
    OR ("status" IN ('ACCEPTED', 'REJECTED')
      AND "id_reviewed_by" IS NOT NULL
      AND "reviewed_at" IS NOT NULL)
  )
);

CREATE TABLE "UserNotifications" (
  "id_notification" uuid PRIMARY KEY,
  "id_user" uuid NOT NULL,
  "id_report" uuid,
  "type" user_notification_type NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "read_at" timestamptz
);

CREATE INDEX "idx_user_notifications_user_created_at" ON "UserNotifications" ("id_user", "created_at");

ALTER TABLE "ReportAppeals" ADD FOREIGN KEY ("id_report") REFERENCES "Report" ("id_report") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "ReportAppeals" ADD FOREIGN KEY ("id_user") REFERENCES "User" ("id_user") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "ReportAppeals" ADD FOREIGN KEY ("id_reviewed_by") REFERENCES "User" ("id_user") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "UserNotifications" ADD FOREIGN KEY ("id_user") REFERENCES "User" ("id_user") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "UserNotifications" ADD FOREIGN KEY ("id_report") REFERENCES "Report" ("id_report") DEFERRABLE INITIALLY IMMEDIATE;

COMMIT;
