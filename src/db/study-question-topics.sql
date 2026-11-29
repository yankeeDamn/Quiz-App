BEGIN;
-- Optional additive tagging; does not change existing questions or PYQ provenance.
CREATE TABLE IF NOT EXISTS study_question_topics (
 question_id uuid NOT NULL REFERENCES mock_questions(id) ON DELETE CASCADE,
 topic_id uuid NOT NULL REFERENCES study_topics(id) ON DELETE CASCADE,
 tagged_by text NOT NULL,
 tagged_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(question_id,topic_id)
);
CREATE INDEX IF NOT EXISTS study_question_topics_by_topic ON study_question_topics(topic_id,question_id);
COMMIT;
