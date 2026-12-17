CREATE TABLE admin_action_logs (
    id BIGSERIAL PRIMARY KEY,
    opd_id INTEGER NOT NULL REFERENCES opd(id),
    actor_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    target_pegawai_ids INTEGER[] NOT NULL DEFAULT '{}',
    detail JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX admin_action_logs_opd_created_idx
    ON admin_action_logs (opd_id, created_at DESC);
