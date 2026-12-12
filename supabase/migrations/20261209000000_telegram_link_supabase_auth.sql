-- ════════════════════════════════════════════════════════════════════════════
-- DOTS · Telegram linking + Supabase Auth phone OTP
--
-- Non-destructive: only ADDs a column and NEW tables. No existing table is dropped,
-- recreated or rewritten. Every statement is idempotent (safe to run twice).
--
-- Runs on Supabase AND on plain PostgreSQL (local dev / CI). The Supabase-specific
-- part (roles anon/authenticated, auth.uid()) is wrapped in a guarded DO block.
-- ════════════════════════════════════════════════════════════════════════════

-- 1. Link a DOTS account (public.users) to its Supabase Auth identity (auth.users.id).
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_user_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user_id_key ON users(auth_user_id) WHERE auth_user_id IS NOT NULL;

-- 2. Telegram account mapping. One DOTS user <-> one Telegram account (both UNIQUE).
--    Identity = Telegram numeric user id + private chat id. Username is display-only.
CREATE TABLE IF NOT EXISTS telegram_links (
  user_id      text        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tg_user_id   bigint      NOT NULL UNIQUE,
  chat_id      bigint      NOT NULL UNIQUE,
  tg_username  text,
  linked_at    timestamptz NOT NULL DEFAULT now()
);

-- 3. One-time linking codes. Only the SHA-256 hash of the code is stored.
CREATE TABLE IF NOT EXISTS telegram_link_codes (
  id                  bigserial   PRIMARY KEY,
  user_id             text        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash           text        NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at          timestamptz NOT NULL,
  used_at             timestamptz,
  claimed_tg_user_id  bigint,          -- Telegram user who sent /link (pending phone check)
  claimed_chat_id     bigint,
  claimed_at          timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telegram_link_codes_user_idx    ON telegram_link_codes(user_id) WHERE used_at IS NULL;
CREATE INDEX IF NOT EXISTS telegram_link_codes_claimed_idx ON telegram_link_codes(claimed_tg_user_id) WHERE used_at IS NULL;

-- 4. Linking audit trail (no codes, no phone numbers).
CREATE TABLE IF NOT EXISTS telegram_link_audit (
  id          bigserial   PRIMARY KEY,
  user_id     text        REFERENCES users(id) ON DELETE SET NULL,
  tg_user_id  bigint,
  event       text        NOT NULL CHECK (event IN ('code_created','claimed','linked','unlinked','invalid_code','phone_mismatch','already_linked','rate_limited')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telegram_link_audit_user_idx ON telegram_link_audit(user_id, created_at DESC);

-- 5. OTP delivery audit (written by the Send SMS Hook Edge Function). NEVER the OTP itself.
CREATE TABLE IF NOT EXISTS otp_delivery_audit (
  id            bigserial   PRIMARY KEY,
  auth_user_id  uuid,
  user_id       text        REFERENCES users(id) ON DELETE SET NULL,
  status        text        NOT NULL CHECK (status IN ('sent','no_account','no_link','phone_mismatch','telegram_error')),
  detail        text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS otp_delivery_audit_user_idx ON otp_delivery_audit(auth_user_id, created_at DESC);

-- 6. Login challenges (state between "password OK" and "OTP verified").
--    Cookie holds a random 256-bit token; only its SHA-256 is stored here.
CREATE TABLE IF NOT EXISTS auth_challenges (
  id_hash       text        PRIMARY KEY CHECK (id_hash ~ '^[0-9a-f]{64}$'),
  user_id       text        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  auth_user_id  uuid        NOT NULL,
  phone         text        NOT NULL,
  attempts      int         NOT NULL DEFAULT 0,
  sends         int         NOT NULL DEFAULT 1,
  last_sent_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_challenges_user_idx ON auth_challenges(user_id);

-- 7. Distributed rate limiting (fixed window). Keys are SHA-256 hashes (no raw IPs/usernames).
CREATE TABLE IF NOT EXISTS rate_limits (
  key           text        PRIMARY KEY,
  window_start  timestamptz NOT NULL,
  count         int         NOT NULL
);

-- 8. Telegram update de-duplication (Telegram re-delivers on non-2xx / timeouts).
CREATE TABLE IF NOT EXISTS telegram_updates (
  update_id    bigint      PRIMARY KEY,
  received_at  timestamptz NOT NULL DEFAULT now()
);

-- 9. RLS on every new table. The Next.js server connects as the table owner (bypasses RLS);
--    the Edge Function uses service_role (bypasses RLS). Browser roles get nothing,
--    except: an authenticated user may READ their own Telegram mapping.
ALTER TABLE telegram_links      ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_link_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_link_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE otp_delivery_audit  ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_challenges     ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limits         ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_updates    ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE NOTICE 'Supabase roles/auth schema not found: skipping grants & policies (plain PostgreSQL).';
    RETURN;
  END IF;

  -- Defence in depth: browser-facing roles cannot touch sensitive tables at all.
  EXECUTE 'REVOKE ALL ON telegram_links, telegram_link_codes, telegram_link_audit, otp_delivery_audit,
                         auth_challenges, rate_limits, telegram_updates FROM anon, authenticated';
  EXECUTE 'REVOKE ALL ON SEQUENCE telegram_link_codes_id_seq, telegram_link_audit_id_seq, otp_delivery_audit_id_seq FROM anon, authenticated';
  EXECUTE 'GRANT SELECT ON telegram_links TO authenticated';
  -- Existing DOTS tables already have RLS enabled without policies (deny). The app never uses the
  -- Data API, so also remove table privileges from browser roles (non-destructive, reversible).
  EXECUTE 'REVOKE ALL ON users, kurirs, jenis_dokumen, employees, qr_stickers, documents,
                         document_history, notifications FROM anon, authenticated';

  -- Helper in a NON-exposed schema: maps auth.uid() -> public.users.id without
  -- granting browser roles any access to public.users (which holds password hashes).
  EXECUTE 'CREATE SCHEMA IF NOT EXISTS private';
  EXECUTE 'REVOKE ALL ON SCHEMA private FROM PUBLIC, anon';
  EXECUTE 'GRANT USAGE ON SCHEMA private TO authenticated';
  EXECUTE $f$
    CREATE OR REPLACE FUNCTION private.dots_user_id() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS 'SELECT id FROM public.users WHERE auth_user_id = auth.uid()'
  $f$;
  EXECUTE 'REVOKE ALL ON FUNCTION private.dots_user_id() FROM PUBLIC, anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION private.dots_user_id() TO authenticated';

  EXECUTE 'DROP POLICY IF EXISTS telegram_links_select_own ON telegram_links';
  EXECUTE 'CREATE POLICY telegram_links_select_own ON telegram_links FOR SELECT TO authenticated
           USING (user_id = (SELECT private.dots_user_id()))';
  -- No INSERT/UPDATE/DELETE policies: nobody but the server can change a chat id.
END
$$;
