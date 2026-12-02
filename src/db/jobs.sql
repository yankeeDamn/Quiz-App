CREATE TABLE IF NOT EXISTS career_jobs (
 id text PRIMARY KEY,
 listing jsonb NOT NULL CHECK (jsonb_typeof(listing) = 'object'),
 source_key text UNIQUE,
 deleted boolean NOT NULL DEFAULT false,
 last_seen_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS career_job_sync (
 provider text PRIMARY KEY,
 attempted_at timestamptz NOT NULL,
 succeeded_at timestamptz,
 imported integer NOT NULL DEFAULT 0,
 state text NOT NULL CHECK (state IN ('running','ok','failed'))
);
