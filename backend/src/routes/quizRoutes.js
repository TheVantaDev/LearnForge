const router = require('express').Router();
const {
  getQuizzesForLesson,
  submitQuiz,
  createQuiz,
} = require('../controllers/quizController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

// Static segment before dynamic params
router.get('/lesson/:lessonId', getQuizzesForLesson);
router.post('/submit', submitQuiz);
router.post('/', requireAuth, requireAdmin, createQuiz);

module.exports = router;
