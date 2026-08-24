-- ============================================================
-- Migration 003 (Phase 4): Interactive lesson quizzes & attempts
-- ============================================================

CREATE TABLE quizzes (
    id             SERIAL PRIMARY KEY,
    lesson_id      INT NOT NULL REFERENCES lessons(lesson_id) ON DELETE CASCADE,
    question       TEXT NOT NULL,
    options        JSONB NOT NULL,          -- e.g. ["Option A","Option B","Option C","Option D"]
    correct_option INT NOT NULL CHECK (correct_option BETWEEN 0 AND 3),
    explanation    TEXT,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_quizzes_lesson ON quizzes(lesson_id);

CREATE TABLE quiz_attempts (
    id              SERIAL PRIMARY KEY,
    user_id         VARCHAR(36) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    quiz_id         INT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    selected_option INT NOT NULL,
    is_correct      BOOLEAN NOT NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_quiz_attempts_user ON quiz_attempts(user_id);
CREATE INDEX idx_quiz_attempts_quiz ON quiz_attempts(quiz_id);

-- ============================================================
-- SEED DATA - 3 MCQs each for the seeded React, Cloud Computing
-- and DSA lessons so quizzes appear immediately on course pages.
-- ============================================================

INSERT INTO quizzes (lesson_id, question, options, correct_option, explanation)
SELECT 7, q.question, q.options::JSONB, q.correct_option, q.explanation
FROM (VALUES
    ('What hook is used to add local state to a function component?',
     '["useState","useFetch","useRedux","componentDidMount"]'::JSONB,
     0,
     'useState declares a state variable and returns [value, setter].'),
    ('Which prop passes data from a parent component to a child component?',
     '["state","props","context","refs"]'::JSONB,
     1,
     'Props (properties) are read-only inputs passed down the component tree.'),
    ('What does JSX compile down to in a React application?',
     '["HTML strings","DOM nodes directly","React.createElement() calls","CSS selectors"]'::JSONB,
     2,
     'JSX is syntactic sugar for React.createElement(), which produces element descriptions.')
) AS q(question, options, correct_option, explanation)
WHERE NOT EXISTS (
    SELECT 1 FROM quizzes WHERE question = q.question
);

INSERT INTO quizzes (lesson_id, question, options, correct_option, explanation)
SELECT 10, q.question, q.options::JSONB, q.correct_option, q.explanation
FROM (VALUES
    ('Which cloud service model provides the HIGHEST level of abstraction?',
     '["IaaS","PaaS","SaaS","On-premises"]'::JSONB,
     2,
     'SaaS delivers complete applications; the provider manages everything below the app.'),
    ('In cloud computing, what does "elasticity" primarily enable?',
     '["Permanent fixed pricing","Automatic scaling of resources with demand","Manual server swaps","Vendor lock-in"]'::JSONB,
     1,
     'Elastic compute grows and shrinks capacity automatically to match workload demand.'),
    ('Which technology packages an application with its dependencies for consistent deployment?',
     '["FTP","Containers (e.g. Docker)","SSH","VPN"]'::JSONB,
     1,
     'Containers bundle code + runtime + libraries so the app runs identically anywhere.')
) AS q(question, options, correct_option, explanation)
WHERE NOT EXISTS (
    SELECT 1 FROM quizzes WHERE question = q.question
);

INSERT INTO quizzes (lesson_id, question, options, correct_option, explanation)
SELECT 4, q.question, q.options::JSONB, q.correct_option, q.explanation
FROM (VALUES
    ('What is the time complexity of accessing an array element by index?',
     '["O(1)","O(log n)","O(n)","O(n log n)"]'::JSONB,
     0,
     'Arrays offer constant-time random access via the base address + offset.'),
    ('Which data structure processes elements in First-In-First-Out order?',
     '["Stack","Queue","Binary tree","HashMap"]'::JSONB,
     1,
     'Queues enqueue at the rear and dequeue from the front (FIFO).'),
    ('Which structure gives average O(1) key lookups?',
     '["Linked list","Hash map","Array","Heap"]'::JSONB,
     1,
     'Hash maps bucket keys so lookup does not scale with the number of entries.')
) AS q(question, options, correct_option, explanation)
WHERE NOT EXISTS (
    SELECT 1 FROM quizzes WHERE question = q.question
);
