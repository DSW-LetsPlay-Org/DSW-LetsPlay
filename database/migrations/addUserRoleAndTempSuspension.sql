DO $$
BEGIN
    CREATE TYPE "user_role" AS ENUM ('USER', 'MODERATOR', 'ADMIN');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

ALTER TYPE "account_status" ADD VALUE IF NOT EXISTS 'SUSPENDED';

ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS "role" user_role NOT NULL DEFAULT 'USER',
    ADD COLUMN IF NOT EXISTS "suspended_until" timestamptz;
