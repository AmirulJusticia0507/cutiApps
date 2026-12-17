CREATE TABLE passkey_users (
    pegawai_id INTEGER PRIMARY KEY REFERENCES pegawai(id) ON DELETE CASCADE,
    user_handle BYTEA NOT NULL UNIQUE CHECK (octet_length(user_handle) BETWEEN 16 AND 64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE passkey_credentials (
    credential_id BYTEA PRIMARY KEY,
    pegawai_id INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
    credential_encrypted BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ
);

CREATE INDEX passkey_credentials_employee_idx ON passkey_credentials (pegawai_id, created_at);

CREATE TABLE passkey_sessions (
    id TEXT PRIMARY KEY,
    pegawai_id INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL CHECK (purpose IN ('registration', 'login')),
    session_data JSONB NOT NULL,
    origin TEXT NOT NULL,
    rp_id TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX passkey_sessions_expiry_idx ON passkey_sessions (expires_at);
