DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'social_notification_type') THEN
        CREATE TYPE "social_notification_type" AS ENUM (
            'NEW_FOLLOWER',
            'NEW_COMMENT',
            'NEW_REACTION',
            'MENTION'
        );
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS "SocialNotifications" (
    "id_notification" uuid PRIMARY KEY,
    "id_user" uuid NOT NULL REFERENCES "User" ("id_user") ON DELETE CASCADE,
    "id_actor" uuid NOT NULL REFERENCES "User" ("id_user") ON DELETE CASCADE,
    "type" social_notification_type NOT NULL,
    "id_post" uuid REFERENCES "Post" ("id_post") ON DELETE CASCADE,
    "id_comment" uuid REFERENCES "Comment" ("id_comment") ON DELETE CASCADE,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "read_at" timestamptz
);

CREATE INDEX IF NOT EXISTS "idx_social_notifications_user_created_at"
    ON "SocialNotifications" ("id_user", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_social_notifications_user_unread"
    ON "SocialNotifications" ("id_user", "read_at");
