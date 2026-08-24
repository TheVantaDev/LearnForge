const router = require('express').Router();
const {
  getQuizzesForLesson,
  submitQuiz,
} = require('../controllers/quizController');

// Static segment before dynamic params
router.get('/lesson/:lessonId', getQuizzesForLesson);
router.post('/submit', submitQuiz);

module.exports = router;
