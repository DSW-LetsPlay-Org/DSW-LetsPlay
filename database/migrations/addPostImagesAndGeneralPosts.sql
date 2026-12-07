BEGIN;

ALTER TABLE "Post" ALTER COLUMN "id_videogame" DROP NOT NULL;

CREATE TABLE "PostImages" (
  "id_image" uuid PRIMARY KEY,
  "id_post" uuid NOT NULL,
  "image_url" varchar(500) NOT NULL,
  "position" smallint NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_post_images_position" CHECK ("position" >= 0 AND "position" < 3),
  CONSTRAINT "chk_post_images_not_empty" CHECK (btrim("image_url") <> ''),
  CONSTRAINT "uq_post_images_position" UNIQUE ("id_post", "position"),
  CONSTRAINT "fk_post_images_post"
    FOREIGN KEY ("id_post") REFERENCES "Post" ("id_post")
    ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE
);

COMMIT;
