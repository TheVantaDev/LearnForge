"""
recommender.py - LearnForge AI course recommendation engine.

Blends a scikit-learn content-based model (cosine similarity over course
feature vectors) with an intelligent guidance layer driven by the learner's
quiz mastery:

    avg quiz score >= 75%  -> recommend the NEXT difficulty tier
    avg quiz score <  50%  -> recommend foundational courses in that topic
    cold start             -> top-rated popular courses

Returns the top 3-4 courses with matchScore (%), a human-readable reason
and full course metadata.
"""

import os

import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.preprocessing import normalize

import psycopg2
import psycopg2.extras

DIFFICULTY_TIERS = {"Beginner": 0, "Intermediate": 1, "Advanced": 2}

DB_CONF = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", "5432")),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", "postgres"),
    "dbname": os.getenv("DB_NAME", "learnforge"),
}


def _connect():
    return psycopg2.connect(**DB_CONF)


# ----------------------------------------------------------------------
# Data loading
# ----------------------------------------------------------------------

def load_courses() -> pd.DataFrame:
    """All available courses with metadata used for feature building."""
    query = """
        SELECT course_id   AS "courseId",
               course_title AS title,
               course_description AS description,
               category,
               difficulty,
               students,
               rating
          FROM courses
    """
    with _connect() as conn:
        return pd.read_sql(query, conn)


def load_user_engagement(user_id: str):
    """
    Returns (watch_df, quiz_df):

    watch_df : per-course engagement - lessons watched, seconds watched,
               lessons completed, total lessons.
    quiz_df  : per-category quiz performance - attempts, correct count,
               average score percentage.
    """
    watch_query = """
        SELECT c.course_id                          AS course_id,
               c.category,
               COUNT(DISTINCT lp.lesson_id)         AS lessons_watched,
               COALESCE(SUM(lp.watch_time_seconds), 0) AS seconds_watched,
               COUNT(DISTINCT CASE WHEN lp.completed THEN lp.lesson_id END) AS lessons_completed,
               (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.course_id) AS total_lessons
          FROM lesson_progress lp
          JOIN lessons l ON l.lesson_id = lp.lesson_id
          JOIN courses c ON c.course_id = l.course_id
         WHERE lp.user_id = %s
      GROUP BY c.course_id, c.category
    """

    # Completion rate from the coarse progress table too (completed_lessons INT[])
    completion_query = """
        SELECT p.course_id,
               array_length(p.completed_lessons, 1) AS completed_count
          FROM progress p
         WHERE p.user_id = %s
    """

    quiz_query = """
        SELECT c.category,
               COUNT(*)                                            AS attempts,
               SUM(CASE WHEN qa.is_correct THEN 1 ELSE 0 END)      AS correct_count,
               AVG(CASE WHEN qa.is_correct THEN 100.0 ELSE 0.0 END) AS avg_score_pct
          FROM quiz_attempts qa
          JOIN quizzes q ON q.id = qa.quiz_id
          JOIN lessons l ON l.lesson_id = q.lesson_id
          JOIN courses c ON c.course_id = l.course_id
         WHERE qa.user_id = %s
      GROUP BY c.category
    """

    with _connect() as conn:
        watch_df = pd.read_sql(watch_query, conn, params=(user_id,))
        completion_df = pd.read_sql(completion_query, conn, params=(user_id,))
        quiz_df = pd.read_sql(quiz_query, conn, params=(user_id,))

    if not completion_df.empty:
        comp = completion_df.dropna(subset=["completed_count"])
        comp = comp[comp["completed_count"] > 0]
        merged = watch_df.merge(comp, on="course_id", how="left")
        merged["completed_count"] = merged["completed_count"].fillna(0)
        merged["lessons_completed"] = (
            merged["lessons_completed"] + merged["completed_count"]
        ).clip(upper=merged["total_lessons"])
        watch_df = merged.drop(columns=["completed_count"])

    return watch_df, quiz_df


# ----------------------------------------------------------------------
# Feature engineering (content-based model)
# ----------------------------------------------------------------------

def build_course_features(courses: pd.DataFrame, categories):
    """
    Course vector layout:
      [ one-hot(category) | difficulty tier (0-2)/2 | rating /5 | log popularity ]
    """
    max_students = max(float(courses["students"].max()), 1.0)

    def course_vector(row):
        one_hot = [1.0 if cat == row["category"] else 0.0 for cat in categories]
        difficulty = DIFFICULTY_TIERS.get(row["difficulty"], 0) / 2.0
        rating = float(row["rating"]) / 5.0
        popularity = np.log1p(float(row["students"])) / np.log1p(max_students)
        return np.array(one_hot + [difficulty, rating, popularity])

    matrix = np.vstack([course_vector(row) for _, row in courses.iterrows()])
    return normalize(matrix)


def build_user_profile_vector(watch_df: pd.DataFrame, courses: pd.DataFrame,
                              course_matrix: np.ndarray, categories):
    """
    Learner taste profile = engagement-weighted centroid of the feature
    vectors of every course they touched.
    """
    id_to_index = {cid: i for i, cid in enumerate(courses["courseId"])}

    weights = []
    vectors = []
    for _, row in watch_df.iterrows():
        idx = id_to_index.get(int(row["course_id"]))
        if idx is None:
            continue
        total = max(int(row["total_lessons"]), 1)
        completion_ratio = float(row["lessons_completed"]) / total
        weight = 1.0 + completion_ratio * 4.0 + min(float(row["seconds_watched"]) / 3600.0, 5.0)
        weights.append(weight)
        vectors.append(course_matrix[idx])

    if not vectors:
        return None

    profile = np.average(np.vstack(vectors), axis=0, weights=weights)
    return normalize(profile.reshape(1, -1))


# ----------------------------------------------------------------------
# Intelligent guidance layer
# ----------------------------------------------------------------------

def next_tier(difficulty: str) -> str:
    order = ["Beginner", "Intermediate", "Advanced"]
    try:
        return order[min(order.index(difficulty) + 1, len(order) - 1)]
    except ValueError:
        return "Intermediate"


def compute_mastery(quiz_df: pd.DataFrame, watch_df: pd.DataFrame, courses: pd.DataFrame):
    """
    Mastery score (0-100) per category blending quiz accuracy (70%) with
    course completion rate (30%).
    """
    mastery = {}
    quiz_by_cat = {row["category"]: float(row["avg_score_pct"] or 0) for _, row in quiz_df.iterrows()}
    totals = courses.groupby("category")["totalLessons"].sum().to_dict() if "totalLessons" in courses else {}

    for _, row in watch_df.iterrows():
        cat = row["category"]
        completion_pct = (
            float(row["lessons_completed"]) / max(float(row["total_lessons"]), 1) * 100.0
        )
        quiz_part = quiz_by_cat.get(cat, completion_pct)  # no quizzes yet -> use completion
        mastery[cat] = round(0.7 * quiz_part + 0.3 * completion_pct)

    for cat, score in quiz_by_cat.items():
        mastery.setdefault(cat, round(score))

    # Courses table has no lesson counts here - fall back to quiz-only mastery
    del totals
    return mastery


def recommend_for_user(user_id: str, top_n: int = 4):
    """Full pipeline: load data -> model scoring -> guidance rules -> output."""
    courses = load_courses()
    if courses.empty:
        return []

    categories = sorted(courses["category"].dropna().unique())
    courses["totalLessons"] = 0  # placeholder, mastery uses its own aggregates
    course_matrix = build_course_features(courses, categories)

    watch_df, quiz_df = load_user_engagement(user_id)

    # ---------------- Cold start ----------------
    if watch_df.empty and quiz_df.empty:
        ranked = courses.sort_values(
            by=["rating", "students"], ascending=False
        ).head(top_n)
        recs = []
        for rank, (_, row) in enumerate(ranked.iterrows(), start=1):
            recs.append({
                "courseId": int(row["courseId"]),
                "title": row["title"],
                "description": row["description"],
                "category": row["category"],
                "difficulty": row["difficulty"],
                "rating": float(row["rating"]),
                "students": int(row["students"]),
                "matchScore": max(96 - rank * 6, 72),
                "reason": f"Popular pick - top rated ({row['rating']}/5) with "
                          f"{int(row['students']):,} learners",
                "strategy": "cold_start",
            })
        return recs

    # ---------------- Personalised ranking ----------------
    profile_vec = build_user_profile_vector(watch_df, courses, course_matrix, categories)
    similarity = cosine_similarity(profile_vec, course_matrix)[0]

    mastery = compute_mastery(quiz_df, watch_df, courses)
    engaged_ids = set(int(c) for c in watch_df["course_id"])
    completed_courses = {
        int(row["course_id"])
        for _, row in watch_df.iterrows()
        if row["lessons_completed"] >= row["total_lessons"] and row["total_lessons"] > 0
    }

    # Category of the learner's strongest topic drives the headline reason
    strongest_category = max(mastery, key=mastery.get) if mastery else None
    best_quiz_score = None
    if not quiz_df.empty:
        qrow = quiz_df.loc[quiz_df["avg_score_pct"].idxmax()]
        best_quiz_score = (qrow["category"], float(qrow["avg_score_pct"] or 0))

    candidates = []
    for i, row in courses.iterrows():
        cid = int(row["courseId"])
        if cid in completed_courses:
            continue  # already finished - never recommend again

        cat = row["category"]
        m = mastery.get(cat)

        strategy = "similarity"
        boost = 0.0
        reason = None

        if m is not None and m >= 75 and cid not in engaged_ids:
            # High performers get pushed up a tier within their topic
            target_tier = DIFFICULTY_TIERS.get(next_tier(row["difficulty"]), 1)
            course_tier = DIFFICULTY_TIERS.get(row["difficulty"], 0)
            if course_tier == target_tier or (cat == strongest_category and course_tier >= 1):
                strategy = "level_up"
                boost += 18.0
                if best_quiz_score and best_quiz_score[0] == cat:
                    reason = (f"Based on your {best_quiz_score[1]:.0f}% average score in "
                              f"{cat} - ready for {row['difficulty']} level")
                else:
                    reason = f"You mastered {cat} basics - step up to {row['difficulty']}"

        elif m is not None and m < 50 and cid not in engaged_ids:
            # Struggling learners get sent back to foundations in-topic
            if row["difficulty"] == "Beginner" and cat == strongest_category:
                strategy = "foundation"
                boost += 15.0
                reason = (f"Strengthen your foundations - your recent {cat} quiz "
                          f"scores suggest revisiting the basics")

        elif cid in engaged_ids:
            strategy = "continue"
            boost += 12.0
            reason = f"Continue where you left off in {row['title'][:48]}"

        if reason is None:
            if cat == strongest_category:
                reason = f"Builds directly on your progress in {cat}"
            else:
                reason = f"Learners of {strongest_category} often enjoy this {cat} course"

        base = float(similarity[i]) * 100.0
        match_score = int(np.clip(base * 0.6 + boost + 25.0, 41, 99))
        if strategy == "continue":
            match_score = int(np.clip(match_score + 8, 41, 99))

        candidates.append({
            "courseId": cid,
            "title": row["title"],
            "description": row["description"],
            "category": cat,
            "difficulty": row["difficulty"],
            "rating": float(row["rating"]),
            "students": int(row["students"]),
            "matchScore": match_score,
            "reason": reason,
            "strategy": strategy,
        })

    candidates.sort(key=lambda r: r["matchScore"], reverse=True)
    return candidates[:top_n]
