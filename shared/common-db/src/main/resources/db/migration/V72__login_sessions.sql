CREATE TABLE login_session (
    subject uuid PRIMARY KEY,
    access_id uuid NOT NULL UNIQUE,
    refresh_hash bytea NOT NULL UNIQUE,
    profile jsonb NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX login_session_expiry ON login_session (expires_at);
