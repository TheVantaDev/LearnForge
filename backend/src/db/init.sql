-- ============================================================
-- LearnForge - PostgreSQL Initialization Script
-- Migrated from MySQL/MariaDB (dataset.sql) to PostgreSQL
-- Runs automatically on container start (docker-entrypoint-initdb.d)
-- and via the Node.js migration runner in src/config/db.js
-- ============================================================

-- Extension used to accelerate ILIKE full-text search on courses
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ------------------------------------------------------------
-- Helper: automatic updated_at maintenance (replaces MySQL's
-- ON UPDATE CURRENT_TIMESTAMP behaviour)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------
-- 1. USERS
-- ------------------------------------------------------------
CREATE TABLE users (
    user_id      VARCHAR(36) PRIMARY KEY,
    name         VARCHAR(100) NOT NULL,
    email        VARCHAR(150) UNIQUE NOT NULL,
    provider     VARCHAR(50),
    provider_id  VARCHAR(100),
    avatar_url   VARCHAR(255),
    bio          TEXT,
    location     VARCHAR(150),
    is_admin     BOOLEAN DEFAULT FALSE,
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ------------------------------------------------------------
-- 2. COURSES
-- ------------------------------------------------------------
CREATE TABLE courses (
    course_id          SERIAL PRIMARY KEY,
    course_title       VARCHAR(200) NOT NULL,
    course_description TEXT,
    category           VARCHAR(100),
    difficulty         VARCHAR(50),
    instructor         VARCHAR(100),
    duration           VARCHAR(50),
    students           INT DEFAULT 0,
    rating             NUMERIC(3,2) DEFAULT 0.0,
    created_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

DROP TRIGGER IF EXISTS trg_courses_updated_at ON courses;
CREATE TRIGGER trg_courses_updated_at
    BEFORE UPDATE ON courses
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_courses_title_trgm ON courses USING gin (course_title gin_trgm_ops);
CREATE INDEX idx_courses_description_trgm ON courses USING gin (course_description gin_trgm_ops);
CREATE INDEX idx_courses_category ON courses(category);

-- ------------------------------------------------------------
-- 3. LESSONS
-- ------------------------------------------------------------
CREATE TABLE lessons (
    lesson_id   SERIAL PRIMARY KEY,
    course_id   INT NOT NULL REFERENCES courses(course_id) ON DELETE CASCADE,
    lesson_name VARCHAR(200) NOT NULL,
    video_url   VARCHAR(500),
    duration    VARCHAR(50),
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

DROP TRIGGER IF EXISTS trg_lessons_updated_at ON lessons;
CREATE TRIGGER trg_lessons_updated_at
    BEFORE UPDATE ON lessons
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_lessons_course ON lessons(course_id);

-- ------------------------------------------------------------
-- 4. LESSON RESOURCES
-- (MySQL ENUM migrated to VARCHAR for portability:
--  LEETCODE | GITHUB | GFG | OTHER)
-- ------------------------------------------------------------
CREATE TABLE lesson_resources (
    id             SERIAL PRIMARY KEY,
    lesson_id      INT NOT NULL REFERENCES lessons(lesson_id) ON DELETE CASCADE,
    resource_type  VARCHAR(50) NOT NULL DEFAULT 'OTHER',
    resource_url   VARCHAR(500) NOT NULL,
    resource_title VARCHAR(255),
    display_order  INT DEFAULT 0,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_resource_lesson FOREIGN KEY (lesson_id)
        REFERENCES lessons(lesson_id) ON DELETE CASCADE
);

CREATE INDEX idx_lesson_resources ON lesson_resources(lesson_id, resource_type);

-- ------------------------------------------------------------
-- 5. PROGRESS (per user per course; completed lesson id array)
-- ------------------------------------------------------------
CREATE TABLE progress (
    id                SERIAL PRIMARY KEY,
    user_id           VARCHAR(36) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    course_id         INT NOT NULL REFERENCES courses(course_id) ON DELETE CASCADE,
    completed_lessons INT[] DEFAULT '{}',
    created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

DROP TRIGGER IF EXISTS trg_progress_updated_at ON progress;
CREATE TRIGGER trg_progress_updated_at
    BEFORE UPDATE ON progress
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE UNIQUE INDEX idx_progress_user_course ON progress(user_id, course_id);
CREATE INDEX idx_progress_user ON progress(user_id);

-- ------------------------------------------------------------
-- 6. LESSON PROGRESS (playback engagement tracking)
-- ------------------------------------------------------------
CREATE TABLE lesson_progress (
    id                 SERIAL PRIMARY KEY,
    user_id            VARCHAR(36) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    lesson_id          INT NOT NULL REFERENCES lessons(lesson_id) ON DELETE CASCADE,
    watch_time_seconds INT DEFAULT 0,
    completed          BOOLEAN DEFAULT FALSE,
    last_watched_at    TIMESTAMP,
    play_count         INT DEFAULT 0,
    pause_count        INT DEFAULT 0,
    last_position      VARCHAR(20),
    created_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_lesson UNIQUE (user_id, lesson_id)
);

DROP TRIGGER IF EXISTS trg_lesson_progress_updated_at ON lesson_progress;
CREATE TRIGGER trg_lesson_progress_updated_at
    BEFORE UPDATE ON lesson_progress
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_lesson_progress_user ON lesson_progress(user_id);

-- ------------------------------------------------------------
-- 7. VIDEO PROGRESS (resume playback positions)
-- ------------------------------------------------------------
CREATE TABLE video_progress (
    id           SERIAL PRIMARY KEY,
    user_id      VARCHAR(36) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    lesson_id    INT NOT NULL REFERENCES lessons(lesson_id) ON DELETE CASCADE,
    watch_time   NUMERIC(10,2) NOT NULL,
    duration     NUMERIC(10,2),
    last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_lesson_vp UNIQUE (user_id, lesson_id)
);

DROP TRIGGER IF EXISTS trg_video_progress_updated_at ON video_progress;
CREATE TRIGGER trg_video_progress_updated_at
    BEFORE UPDATE ON video_progress
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_video_progress_user ON video_progress(user_id);

-- ------------------------------------------------------------
-- 8. USER STREAKS
-- ------------------------------------------------------------
CREATE TABLE user_streaks (
    id                      SERIAL PRIMARY KEY,
    user_id                 VARCHAR(36) NOT NULL UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
    current_streak          INT DEFAULT 0,
    longest_streak          INT DEFAULT 0,
    last_active_date        DATE,
    total_lessons_completed INT DEFAULT 0,
    created_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

DROP TRIGGER IF EXISTS trg_user_streaks_updated_at ON user_streaks;
CREATE TRIGGER trg_user_streaks_updated_at
    BEFORE UPDATE ON user_streaks
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- SEED DATA
-- ============================================================

-- Demo admin user (fixed UUID so it can be referenced below)
INSERT INTO users (user_id, name, email, provider, provider_id, avatar_url, bio, location, is_admin)
VALUES (
    'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    'Demo Admin',
    'admin@learnforge.dev',
    'github',
    'learnforge-demo',
    'https://api.dicebear.com/7.x/avataaars/svg?seed=LearnForgeAdmin',
    'Welcome to LearnForge! This is the seeded administrator account.',
    'Cloud Campus',
    TRUE
);

-- ---------------- Courses ----------------
INSERT INTO courses (course_title, course_description, category, difficulty, instructor, duration, students, rating)
VALUES
(
    'Complete Web Development Bootcamp',
    'Become a full-stack web developer with HTML, CSS, JavaScript, Node.js and modern tooling. Build real projects while learning the fundamentals of the web platform.',
    'Web Development', 'Beginner', 'Dr. Angela Yu', '32 weeks', 45230, 4.80
),
(
    'Data Structures & Algorithms Masterclass',
    'Master arrays, linked lists, trees, graphs and dynamic programming. Learn how to analyse time complexity and crush technical interviews.',
    'Computer Science', 'Intermediate', 'Striver', '16 weeks', 28750, 4.70
),
(
    'React - The Complete Guide',
    'Learn React from the ground up: components, hooks, routing, state management and performance optimisation, all the way to deployment.',
    'Frontend', 'Intermediate', 'Maximilian Schwarzmuller', '20 weeks', 38900, 4.60
),
(
    'Cloud Computing Fundamentals',
    'Understand cloud service models (IaaS, PaaS, SaaS), virtualization, containers, orchestration with Docker and Kubernetes, and cloud-native architecture patterns.',
    'Cloud Computing', 'Beginner', 'Prof. John Miller', '12 weeks', 19420, 4.50
);

-- ---------------- Lessons ----------------
INSERT INTO lessons (course_id, lesson_name, video_url, duration)
VALUES
    -- Course 1: Web Development Bootcamp
    (1, 'Introduction to Web Development',            'https://youtu.be/W6NZfCO5SIk', '15 min'),
    (1, 'HTML & CSS Basics',                          'https://youtu.be/qcQKq4XABNk', '22 min'),
    (1, 'JavaScript Essentials',                      'https://youtu.be/PkZNo7MFNFg', '55 min'),
    -- Course 2: DSA Masterclass
    (2, 'Introduction to Data Structures',            'https://youtu.be/kqtD5dpn9C8', '18 min'),
    (2, 'Arrays and Strings',                         'https://youtu.be/pTB0EiLXUC8', '40 min'),
    (2, 'Stacks & Queues',                            'https://youtu.be/qcQKq4XABNk', '25 min'),
    -- Course 3: React Complete Guide
    (3, 'React Introduction & Setup',                 'https://youtu.be/SqcY0GlETPk', '20 min'),
    (3, 'Components & Props',                         'https://youtu.be/Ke90Tje7VS0', '35 min'),
    (3, 'Hooks Deep Dive',                            'https://youtu.be/bMknfKXIFA8', '50 min'),
    -- Course 4: Cloud Computing Fundamentals
    (4, 'What is Cloud Computing?',                   'https://youtu.be/qcQKq4XABNk', '14 min'),
    (4, 'IaaS vs PaaS vs SaaS',                       'https://youtu.be/W6NZfCO5SIk', '16 min'),
    (4, 'Virtualization & Containers with Docker',    'https://youtu.be/PkZNo7MFNFg', '48 min');

-- ---------------- Lesson Resources ----------------
INSERT INTO lesson_resources (lesson_id, resource_type, resource_url, resource_title, display_order)
VALUES
    -- Course 1
    (1, 'GFG',      'https://www.geeksforgeeks.org/web-development/',                    'Web Development Guide - GFG',            1),
    (1, 'GITHUB',   'https://github.com/getify/You-Dont-Know-JS',                        'You Don''t Know JS - Book Repo',         2),
    (3, 'LEETCODE', 'https://leetcode.com/problemset/javascript/',                       'JavaScript Problems on LeetCode',        1),
    -- Course 2
    (4, 'LEETCODE', 'https://leetcode.com/problems/two-sum/',                            'Two Sum Problem',                        1),
    (5, 'LEETCODE', 'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/',    'Best Time to Buy and Sell Stock',        1),
    (5, 'LEETCODE', 'https://leetcode.com/problems/contains-duplicate/',                 'Contains Duplicate',                     2),
    (5, 'GITHUB',   'https://github.com/kunal-kushwaha/DSA-Bootcamp-Java',               'DSA Bootcamp Resources',                 3),
    (6, 'GFG',      'https://www.geeksforgeeks.org/stack-data-structure/',               'Stack Data Structure - GFG',             1),
    -- Course 3
    (7, 'GITHUB',   'https://github.com/facebook/react',                                 'React Source Code',                      1),
    (8, 'GFG',      'https://www.geeksforgeeks.org/reactjs-components/',                 'React Components - GFG',                 1),
    (9, 'LEETCODE', 'https://leetcode.com/studyplan/top-interview-150/',                 'Top Interview 150 Study Plan',           1),
    -- Course 4
    (10, 'GFG',     'https://www.geeksforgeeks.org/cloud-computing/',                    'Cloud Computing Notes - GFG',            1),
    (11, 'GITHUB',  'https://github.com/awesome-selfhosted/awesome-selfhosted',          'Awesome Self-Hosted (SaaS Examples)',    1),
    (12, 'GITHUB',  'https://github.com/docker/awesome-compose',                         'Awesome Compose Samples',                1);

-- ---------------- Sample activity for the demo user ----------------
INSERT INTO progress (user_id, course_id, completed_lessons)
VALUES ('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 1, '{1}');

INSERT INTO lesson_progress (user_id, lesson_id, completed, watch_time_seconds, play_count, pause_count)
VALUES ('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 1, TRUE, 900, 2, 3);

INSERT INTO user_streaks (user_id, current_streak, longest_streak, last_active_date, total_lessons_completed)
VALUES ('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 1, 1, CURRENT_DATE, 1);
