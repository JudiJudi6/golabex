CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE SCHEMA IF NOT EXISTS "public";

CREATE TYPE "user_role" AS ENUM ('BUYER', 'BREEDER', 'ADMIN');

CREATE TYPE "user_status" AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'BLOCKED');

CREATE TYPE "email_token_purpose" AS ENUM ('VERIFY_EMAIL', 'RESET_PASSWORD');

CREATE TYPE "application_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TYPE "pigeon_breed" AS ENUM ('RACING_HOMER', 'KING', 'FANTAIL', 'JACOBIN', 'POMERANIAN_POUTER', 'ENGLISH_CARRIER', 'MODENA', 'ROLLER', 'TUMBLER', 'FRILLBACK', 'OTHER');

CREATE TYPE "pigeon_sex" AS ENUM ('MALE', 'FEMALE', 'UNKNOWN');

CREATE TYPE "auction_status" AS ENUM ('DRAFT', 'ACTIVE', 'AWAITING_PAYMENT', 'PAID', 'UNPAID', 'ENDED_NO_BIDS', 'CANCELLED', 'BLOCKED');

CREATE TYPE "payment_status" AS ENUM ('PENDING', 'PAID', 'EXPIRED');

CREATE TYPE "checkout_session_status" AS ENUM ('OPEN', 'COMPLETE', 'EXPIRED');

CREATE TYPE "report_reason" AS ENUM ('FAKE_RING', 'FRAUD', 'INAPPROPRIATE_CONTENT', 'OTHER');

CREATE TYPE "report_status" AS ENUM ('OPEN', 'DISMISSED', 'ACTION_TAKEN');

CREATE TYPE "severity" AS ENUM ('INFO', 'WARN', 'HIGH');

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" CITEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'BUYER',
    "status" "user_status" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "email_verified_at" TIMESTAMPTZ,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "failed_login_window_start" TIMESTAMPTZ,
    "locked_until" TIMESTAMPTZ,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "mfa_secret_enc" BYTEA,
    "mfa_pending_secret_enc" BYTEA,
    "mfa_last_step" BIGINT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "mfa" BOOLEAN NOT NULL DEFAULT false,
    "ip" INET,
    "user_agent" TEXT,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "revoked_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "used_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "email_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "purpose" "email_token_purpose" NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "used_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mfa_recovery_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "code_hash" BYTEA NOT NULL,
    "used_at" TIMESTAMPTZ,

    CONSTRAINT "mfa_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "breeder_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "farm_name" TEXT NOT NULL,
    "registry_number" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "motivation" TEXT NOT NULL,
    "status" "application_status" NOT NULL DEFAULT 'PENDING',
    "decided_by" UUID,
    "decision_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "breeder_applications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pigeons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "ring_number" TEXT NOT NULL,
    "breed" "pigeon_breed" NOT NULL,
    "sex" "pigeon_sex" NOT NULL,
    "hatch_year" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pigeons_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "auctions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "pigeon_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "starting_price" INTEGER NOT NULL,
    "current_price" INTEGER NOT NULL,
    "highest_bid_id" UUID,
    "highest_bidder_id" UUID,
    "bid_count" INTEGER NOT NULL DEFAULT 0,
    "duration_hours" INTEGER NOT NULL,
    "ends_at" TIMESTAMPTZ,
    "status" "auction_status" NOT NULL DEFAULT 'DRAFT',
    "winner_id" UUID,
    "blocked_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auctions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "auction_photos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auction_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "auction_photos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "auction_revisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auction_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "changes" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auction_revisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "bids" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auction_id" UUID NOT NULL,
    "bidder_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "ip" INET,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bids_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auction_id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'pln',
    "status" "payment_status" NOT NULL DEFAULT 'PENDING',
    "due_at" TIMESTAMPTZ NOT NULL,
    "stripe_payment_intent" TEXT,
    "paid_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "payment_checkout_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payment_id" UUID NOT NULL,
    "attempt" INTEGER NOT NULL,
    "stripe_session_id" TEXT,
    "url" TEXT,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "status" "checkout_session_status" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_checkout_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "stripe_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "processed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auction_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reason" "report_reason" NOT NULL,
    "details" TEXT,
    "status" "report_status" NOT NULL DEFAULT 'OPEN',
    "resolved_by" UUID,
    "resolution_note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "security_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL,
    "severity" "severity" NOT NULL,
    "user_id" UUID,
    "ip" INET,
    "user_agent" TEXT,
    "request_id" TEXT,
    "details" JSONB,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

CREATE INDEX "users_created_at_idx" ON "users"("created_at") WHERE (status = 'PENDING_VERIFICATION');

CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id") WHERE (revoked_at IS NULL);

CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

CREATE INDEX "refresh_tokens_session_id_idx" ON "refresh_tokens"("session_id");

CREATE UNIQUE INDEX "email_tokens_token_hash_key" ON "email_tokens"("token_hash");

CREATE INDEX "email_tokens_user_id_idx" ON "email_tokens"("user_id");

CREATE INDEX "mfa_recovery_codes_user_id_idx" ON "mfa_recovery_codes"("user_id");

CREATE INDEX "breeder_applications_status_created_at_idx" ON "breeder_applications"("status", "created_at");

CREATE UNIQUE INDEX "breeder_applications_user_id_key" ON "breeder_applications"("user_id") WHERE (status = 'PENDING');

CREATE UNIQUE INDEX "pigeons_ring_number_key" ON "pigeons"("ring_number");

CREATE INDEX "pigeons_ring_number_idx" ON "pigeons" USING GIN ("ring_number" gin_trgm_ops);

CREATE UNIQUE INDEX "auctions_highest_bid_id_key" ON "auctions"("highest_bid_id");

CREATE INDEX "auctions_title_idx" ON "auctions" USING GIN ("title" gin_trgm_ops);

CREATE INDEX "auctions_status_ends_at_idx" ON "auctions"("status", "ends_at");

CREATE INDEX "auctions_seller_id_created_at_idx" ON "auctions"("seller_id", "created_at" DESC);

CREATE UNIQUE INDEX "auctions_pigeon_id_key" ON "auctions"("pigeon_id") WHERE (status IN ('DRAFT', 'ACTIVE', 'AWAITING_PAYMENT'));

CREATE UNIQUE INDEX "auction_photos_auction_id_position_key" ON "auction_photos"("auction_id", "position");

CREATE INDEX "auction_revisions_auction_id_created_at_idx" ON "auction_revisions"("auction_id", "created_at");

CREATE INDEX "bids_auction_id_amount_idx" ON "bids"("auction_id", "amount" DESC);

CREATE INDEX "bids_bidder_id_created_at_idx" ON "bids"("bidder_id", "created_at" DESC);

CREATE UNIQUE INDEX "payments_auction_id_key" ON "payments"("auction_id");

CREATE INDEX "payments_buyer_id_idx" ON "payments"("buyer_id");

CREATE UNIQUE INDEX "payment_checkout_sessions_stripe_session_id_key" ON "payment_checkout_sessions"("stripe_session_id");

CREATE UNIQUE INDEX "payment_checkout_sessions_payment_id_attempt_key" ON "payment_checkout_sessions"("payment_id", "attempt");

CREATE INDEX "reports_status_created_at_idx" ON "reports"("status", "created_at");

CREATE UNIQUE INDEX "reports_auction_id_reporter_id_key" ON "reports"("auction_id", "reporter_id") WHERE (status = 'OPEN');

CREATE INDEX "security_events_created_at_idx" ON "security_events"("created_at" DESC);

CREATE INDEX "security_events_user_id_created_at_idx" ON "security_events"("user_id", "created_at" DESC);

CREATE INDEX "security_events_type_created_at_idx" ON "security_events"("type", "created_at" DESC);

ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mfa_recovery_codes" ADD CONSTRAINT "mfa_recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "breeder_applications" ADD CONSTRAINT "breeder_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "breeder_applications" ADD CONSTRAINT "breeder_applications_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pigeons" ADD CONSTRAINT "pigeons_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auctions" ADD CONSTRAINT "auctions_pigeon_id_fkey" FOREIGN KEY ("pigeon_id") REFERENCES "pigeons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auctions" ADD CONSTRAINT "auctions_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auctions" ADD CONSTRAINT "auctions_highest_bid_id_fkey" FOREIGN KEY ("highest_bid_id") REFERENCES "bids"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auctions" ADD CONSTRAINT "auctions_highest_bidder_id_fkey" FOREIGN KEY ("highest_bidder_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auctions" ADD CONSTRAINT "auctions_winner_id_fkey" FOREIGN KEY ("winner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auction_photos" ADD CONSTRAINT "auction_photos_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "auctions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auction_revisions" ADD CONSTRAINT "auction_revisions_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "auctions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auction_revisions" ADD CONSTRAINT "auction_revisions_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "bids" ADD CONSTRAINT "bids_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "auctions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "bids" ADD CONSTRAINT "bids_bidder_id_fkey" FOREIGN KEY ("bidder_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payments" ADD CONSTRAINT "payments_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "auctions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payments" ADD CONSTRAINT "payments_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_checkout_sessions" ADD CONSTRAINT "payment_checkout_sessions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reports" ADD CONSTRAINT "reports_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "auctions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reports" ADD CONSTRAINT "reports_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "security_events" ADD CONSTRAINT "security_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pigeons" ADD CONSTRAINT "pigeons_ring_number_format" CHECK ("ring_number" ~ '^[A-Z]{2}-[0-9]{4}-[0-9]{2}-[0-9]{1,6}$');

ALTER TABLE "auctions" ADD CONSTRAINT "auctions_starting_price_range" CHECK ("starting_price" BETWEEN 200 AND 99999999);
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_current_price_range" CHECK ("current_price" BETWEEN "starting_price" AND 99999999);
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_bid_count_non_negative" CHECK ("bid_count" >= 0);
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_duration_hours_range" CHECK ("duration_hours" BETWEEN 1 AND 336);
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_ends_at_required_after_draft" CHECK ("status" = 'DRAFT' OR "ends_at" IS NOT NULL);
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_ends_after_created" CHECK ("ends_at" > "created_at");

ALTER TABLE "bids" ADD CONSTRAINT "bids_amount_range" CHECK ("amount" BETWEEN 1 AND 99999999);
