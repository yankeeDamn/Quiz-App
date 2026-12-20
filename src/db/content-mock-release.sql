-- Explicit opt-in; never wired into automatic startup migrations.
CREATE TABLE IF NOT EXISTS content_mock_release_events (
 request_id uuid PRIMARY KEY,
 action text NOT NULL CHECK(action IN ('mock-transfer','mock-publish','mock-rollback')),
 source_id varchar(40) NOT NULL,
 transfer_id uuid REFERENCES content_mock_release_events(request_id),
 actor text NOT NULL,
 fingerprint text NOT NULL CHECK(length(fingerprint)=64),
 package jsonb,
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((action='mock-transfer' AND transfer_id IS NULL AND package IS NOT NULL) OR
        (action<>'mock-transfer' AND transfer_id IS NOT NULL AND package IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS content_mock_release_one_transfer ON content_mock_release_events(source_id) WHERE action='mock-transfer';
CREATE UNIQUE INDEX IF NOT EXISTS content_mock_release_one_action ON content_mock_release_events(transfer_id,action) WHERE transfer_id IS NOT NULL;
