// src/components/LessonQuiz.jsx
// Phase 4: Interactive lesson quiz - 3-question MCQ with animated selection,
// server-side grading, per-question explanations, score badge and confetti
// on a passing grade (which also triggers instant recommendation refresh).
import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  XCircle,
  Award,
  Sparkles,
  RotateCcw,
  Lightbulb,
} from 'lucide-react';
import ApiService from '../services/api';
import { useAuth } from '../context/AuthContext';

const PASSING_PERCENTAGE = 60;

/* ------------------------------------------------------------------ */
/* Lightweight framer-motion confetti (no extra dependency)            */
/* ------------------------------------------------------------------ */

const CONFETTI_COLORS = ['#06B6D4', '#8B5CF6', '#EC4899', '#F59E0B', '#22C55E'];

function Confetti({ pieces = 60 }) {
  const shards = React.useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        id: i,
        x: Math.random() * 100,
        delay: Math.random() * 0.6,
        duration: 1.8 + Math.random() * 1.6,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        size: 6 + Math.random() * 8,
        rotate: Math.random() * 720 - 360,
      })),
    [pieces]
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-30">
      {shards.map((s) => (
        <motion.span
          key={s.id}
          initial={{ x: `${s.x}vw`, y: -20, opacity: 1, rotate: 0 }}
          animate={{ y: '110%', opacity: [1, 1, 0.9, 0], rotate: s.rotate }}
          transition={{ duration: s.duration, delay: s.delay, ease: 'easeIn' }}
          style={{
            position: 'absolute',
            top: 0,
            width: s.size,
            height: s.size * 0.45,
            backgroundColor: s.color,
            borderRadius: 2,
          }}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main quiz component                                                 */
/* ------------------------------------------------------------------ */

export default function LessonQuiz({ lessonId, lessonName }) {
  const { user } = useAuth();
  const userId =
    user?.userId || user?.id || 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState({}); // {quizId: optionIndex}
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // {score,total,percentage,passed,results}
  const [error, setError] = useState(null);
  const quizRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setResult(null);
    setSelected({});
    setError(null);

    ApiService.getQuizzesForLesson(lessonId)
      .then((data) => {
        if (!cancelled) setQuizzes(data?.quizzes || []);
      })
      .catch((err) => console.error('Error loading quizzes:', err))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  const answeredCount = Object.keys(selected).length;
  const allAnswered = quizzes.length > 0 && answeredCount === quizzes.length;

  const chooseOption = (quizId, optionIndex) => {
    if (result) return; // locked after grading until retake
    setSelected((prev) => ({ ...prev, [quizId]: optionIndex }));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const answers = quizzes.map((q) => ({
        quizId: q.id,
        selectedOption: selected[q.id],
      }));
      const res = await ApiService.submitQuiz({ userId, lessonId, answers });
      setResult(res);
      quizRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      // Passing updates mastery -> refresh AI recommendations everywhere
      if (res.passed) {
        try {
          await ApiService.refreshRecommendations(userId);
        } catch { /* cache refresh is best-effort */ }
        window.dispatchEvent(new CustomEvent('learnforge:recommendations-updated'));
      }
    } catch (err) {
      console.error('Quiz submission failed:', err);
      setError('Could not submit your quiz. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetake = () => {
    setResult(null);
    setSelected({});
  };

  if (loading) {
    return (
      <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-6 border border-white/10">
        <p className="text-gray-400 text-sm">🧠 Loading quiz…</p>
      </div>
    );
  }

  if (!quizzes.length) return null; // lessons without seeded quizzes stay clean

  const resultFor = (quizId) => result?.results?.find((r) => r.quizId === quizId);

  return (
    <motion.div
      ref={quizRef}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="relative bg-white/5 backdrop-blur-sm rounded-2xl p-6 border border-white/10"
    >
      {/* Confetti burst overlay when passed */}
      <AnimatePresence>{result?.passed && <Confetti />}</AnimatePresence>

      <div className="flex items-center justify-between mb-6">
        <h3 className="text-xl font-bold text-white flex items-center gap-2">
          <Sparkles size={20} className="text-neon-cyan" />
          Knowledge Check
          <span className="text-xs text-gray-400 font-normal hidden sm:inline">
            · {lessonName}
          </span>
        </h3>
        {result && (
          <button
            onClick={handleRetake}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <RotateCcw size={13} /> Retake
          </button>
        )}
      </div>

      <div className="space-y-6">
        {quizzes.map((quiz, qIdx) => {
          const graded = resultFor(quiz.id);
          return (
            <div key={quiz.id} className="bg-dark-800/40 rounded-xl p-5">
              <p className="text-white font-semibold mb-4">
                <span className="text-neon-purple mr-2">Q{qIdx + 1}.</span>
                {quiz.question}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(quiz.options || []).map((option, optIdx) => {
                  const isSelected = selected[quiz.id] === optIdx;

                  let optionClasses =
                    'border-white/10 bg-white/5 text-gray-200 hover:border-neon-cyan/50 hover:bg-white/10';

                  if (!result) {
                    if (isSelected)
                      optionClasses =
                        'border-neon-cyan bg-neon-cyan/15 text-white shadow-lg shadow-neon-cyan/10';
                  } else if (graded) {
                    const isCorrectOption = graded.correctOption === optIdx;
                    const isUserPick = graded.selectedOption === optIdx;
                    if (isCorrectOption)
                      optionClasses = 'border-green-500 bg-green-500/15 text-green-300';
                    else if (isUserPick)
                      optionClasses = 'border-red-500 bg-red-500/15 text-red-300';
                  }

                  return (
                    <motion.button
                      key={optIdx}
                      type="button"
                      disabled={!!result}
                      whileTap={!result ? { scale: 0.97 } : undefined}
                      animate={
                        isSelected && !result ? { scale: [1, 1.03, 1] } : { scale: 1 }
                      }
                      transition={{ duration: 0.25 }}
                      onClick={() => chooseOption(quiz.id, optIdx)}
                      className={`flex items-center justify-between text-left px-4 py-3 rounded-xl border transition-all ${optionClasses}`}
                    >
                      <span className="text-sm">{option}</span>
                      {result && graded && (
                        <>
                          {graded.correctOption === optIdx && (
                            <CheckCircle2 size={18} className="text-green-400 flex-shrink-0" />
                          )}
                          {graded.selectedOption === optIdx &&
                            graded.correctOption !== optIdx && (
                              <XCircle size={18} className="text-red-400 flex-shrink-0" />
                            )}
                        </>
                      )}
                    </motion.button>
                  );
                })}
              </div>

              {/* Explanation after grading */}
              <AnimatePresence>
                {graded && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className={`mt-3 flex items-start gap-2 text-sm rounded-lg p-3 ${
                      graded.isCorrect
                        ? 'bg-green-500/10 text-green-300'
                        : 'bg-yellow-500/10 text-yellow-200'
                    }`}
                  >
                    <Lightbulb size={16} className="mt-0.5 flex-shrink-0" />
                    <span>{graded.explanation || 'Review this topic and try again!'}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      {/* Submit / results area */}
      {!result ? (
        <div className="mt-6 flex flex-col sm:flex-row items-center gap-4">
          <motion.button
            whileHover={allAnswered ? { scale: 1.04 } : undefined}
            whileTap={allAnswered ? { scale: 0.97 } : undefined}
            disabled={!allAnswered || submitting}
            onClick={handleSubmit}
            className={`px-8 py-3 rounded-xl font-semibold transition-all ${
              allAnswered && !submitting
                ? 'bg-gradient-to-r from-neon-purple to-neon-cyan text-white hover:shadow-lg hover:shadow-neon-purple/30'
                : 'bg-white/10 text-gray-500 cursor-not-allowed'
            }`}
          >
            {submitting ? 'Grading…' : `Submit Quiz (${answeredCount}/${quizzes.length})`}
          </motion.button>
          <p className="text-xs text-gray-500">
            Score 60% or higher to pass and boost your streak 🔥
          </p>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          className={`mt-6 rounded-xl p-5 border ${
            result.passed
              ? 'bg-green-500/10 border-green-500/40'
              : 'bg-red-500/10 border-red-500/40'
          }`}
        >
          <div className="flex items-center gap-4">
            <Award
              size={44}
              className={result.passed ? 'text-green-400' : 'text-red-400'}
            />
            <div>
              <p className="text-2xl font-bold text-white">
                Score: {result.score}/{result.total} ({result.percentage}%)
              </p>
              <p
                className={`text-sm font-semibold ${
                  result.passed ? 'text-green-400' : 'text-red-400'
                }`}
              >
                {result.passed
                  ? '🎉 Passed! Your recommendations have been updated.'
                  : 'Not quite - review the explanations above and retake.'}
              </p>
              {result.streak && (
                <p className="text-xs text-orange-300 mt-1">
                  🔥 Streak: {result.streak.currentStreak} day
                  {result.streak.currentStreak === 1 ? '' : 's'} (longest{' '}
                  {result.streak.longestStreak})
                </p>
              )}
            </div>
            {!result.passed && (
              <button
                onClick={handleRetake}
                className="ml-auto px-5 py-2.5 rounded-xl font-semibold bg-white/10 hover:bg-white/20 text-white transition-all"
              >
                Try Again
              </button>
            )}
          </div>
        </motion.div>
      )}

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
    </motion.div>
  );
}
