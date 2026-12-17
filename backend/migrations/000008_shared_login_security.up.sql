CREATE TABLE captcha_challenges (
    token TEXT PRIMARY KEY,
    answer SMALLINT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX captcha_challenges_expires_idx ON captcha_challenges (expires_at);

CREATE TABLE login_attempt_limits (
    ip_key CHAR(64) PRIMARY KEY,
    attempts INTEGER NOT NULL CHECK (attempts >= 0),
    window_started_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
