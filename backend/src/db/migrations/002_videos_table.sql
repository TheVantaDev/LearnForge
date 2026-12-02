-- ============================================================
-- Migration 002 (Phase 2): Video upload & transcoding tracking
-- ============================================================

CREATE TABLE videos (
    id            SERIAL PRIMARY KEY,
    lesson_id     INT NOT NULL REFERENCES lessons(lesson_id) ON DELETE CASCADE,
    s3_raw_key    VARCHAR(500) NOT NULL,
    s3_hls_key    VARCHAR(500),
    status        VARCHAR(50) DEFAULT 'PENDING'
                  CHECK (status IN ('PENDING','UPLOADING','QUEUED','PROCESSING','READY','FAILED')),
    error_message TEXT,
    file_size     BIGINT,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

DROP TRIGGER IF EXISTS trg_videos_updated_at ON videos;
CREATE TRIGGER trg_videos_updated_at
    BEFORE UPDATE ON videos
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_videos_lesson ON videos(lesson_id);
CREATE INDEX idx_videos_status ON videos(status);
