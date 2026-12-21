CREATE TABLE notifications (
    id BIGSERIAL PRIMARY KEY,
    recipient_pegawai_id INTEGER NOT NULL REFERENCES pegawai(id) ON DELETE CASCADE,
    cuti_id INTEGER REFERENCES cuti(id) ON DELETE SET NULL,
    kind VARCHAR(40) NOT NULL,
    title VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX notifications_recipient_created_idx
    ON notifications (recipient_pegawai_id, created_at DESC);

CREATE INDEX notifications_unread_idx
    ON notifications (recipient_pegawai_id, created_at DESC)
    WHERE read_at IS NULL;
