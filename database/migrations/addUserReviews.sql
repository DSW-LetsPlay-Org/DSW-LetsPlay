BEGIN;

CREATE TABLE IF NOT EXISTS "UserReview" (
  "id_review" uuid PRIMARY KEY,
  "id_reviewer" uuid NOT NULL,
  "id_reviewed_user" uuid NOT NULL,
  "rating" integer NOT NULL,
  "comment" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz,
  CONSTRAINT "chk_user_review_rating" CHECK ("rating" BETWEEN 1 AND 5),
  CONSTRAINT "chk_user_review_no_self" CHECK ("id_reviewer" <> "id_reviewed_user"),
  CONSTRAINT "chk_user_review_comment_length" CHECK ("comment" IS NULL OR char_length(btrim("comment")) <= 500),
  CONSTRAINT "uq_user_review_pair" UNIQUE ("id_reviewer", "id_reviewed_user"),
  CONSTRAINT "fk_user_review_reviewer"
    FOREIGN KEY ("id_reviewer") REFERENCES "User" ("id_user") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT "fk_user_review_reviewed_user"
    FOREIGN KEY ("id_reviewed_user") REFERENCES "User" ("id_user") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE
);

CREATE INDEX IF NOT EXISTS "idx_user_review_reviewed_created"
  ON "UserReview" ("id_reviewed_user", "created_at" DESC);

CREATE TRIGGER "trg_user_review_updated_at"
BEFORE UPDATE ON "UserReview" FOR EACH ROW EXECUTE FUNCTION "fn_set_updated_at"();

COMMIT;
