-- Explicit opt-in migration; apply only to the intended environment after approval.
CREATE TABLE IF NOT EXISTS content_promotion_events (
 request_id uuid PRIMARY KEY,
 action text NOT NULL CHECK(action IN ('append','rollback')),
 target_id varchar(40) NOT NULL,
 actor text NOT NULL,
 fingerprint text NOT NULL CHECK(length(fingerprint)=64),
 before_sections jsonb NOT NULL,
 topic_id varchar(40),
 source_id uuid REFERENCES content_promotion_events(request_id),
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((action='append' AND topic_id IS NOT NULL AND source_id IS NULL) OR
       (action='rollback' AND topic_id IS NULL AND source_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS content_promotion_one_rollback ON content_promotion_events(source_id) WHERE action='rollback';

-- Separate audit ledger for private draft transfers; original mock ledger unchanged.
CREATE TABLE IF NOT EXISTS content_draft_transfer_events (
 request_id uuid PRIMARY KEY,
 actor text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('study','ebook')),
 source_id text NOT NULL,
 fingerprint text NOT NULL CHECK(length(fingerprint)=64),
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
