BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TEMP TABLE expired_accounts ON COMMIT DROP AS
  SELECT id FROM users
  WHERE status = 'PENDING_VERIFICATION' AND created_at < now() - interval '7 days'
  FOR UPDATE;

CREATE TEMP TABLE expired_sessions ON COMMIT DROP AS
  SELECT id FROM sessions
  WHERE expires_at < now() - interval '30 days' OR user_id IN (SELECT id FROM expired_accounts);

DELETE FROM refresh_tokens WHERE session_id IN (SELECT id FROM expired_sessions);
DELETE FROM sessions WHERE id IN (SELECT id FROM expired_sessions);
DELETE FROM email_tokens WHERE user_id IN (SELECT id FROM expired_accounts);

ALTER TABLE security_events DISABLE TRIGGER security_events_append_only;
DELETE FROM security_events WHERE created_at < now() - interval '90 days';
UPDATE security_events SET user_id = NULL WHERE user_id IN (SELECT id FROM expired_accounts);
ALTER TABLE security_events ENABLE TRIGGER security_events_append_only;

DELETE FROM users WHERE id IN (SELECT id FROM expired_accounts);
COMMIT;
