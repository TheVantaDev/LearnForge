const router = require('express').Router();
const {
  getQuizzesForLesson,
  submitQuiz,
  createQuiz,
} = require('../controllers/quizController');

// Static segment before dynamic params
router.get('/lesson/:lessonId', getQuizzesForLesson);
router.post('/submit', submitQuiz);
router.post('/', createQuiz);

module.exports = router;
