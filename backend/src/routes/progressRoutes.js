const router = require('express').Router();
const {
  getUserCourseProgress,
  getAllUserProgress,
  getUserSummary,
  updateProgress,
  undoProgress,
  recordPlay,
  recordPause,
  recordComplete,
  updateWatchTime,
  saveVideoProgress,
  getVideoProgress,
} = require('../controllers/progressController');

// NOTE: static segments must precede dynamic /:userId routes
router.get('/user/:userId/course/:courseId', getUserCourseProgress);
router.get('/user/:userId/summary', getUserSummary);
router.get('/user/:userId', getAllUserProgress);

router.post('/update', updateProgress);
router.post('/undo', undoProgress);

// Video playback tracking
router.post('/play', recordPlay);
router.post('/pause', recordPause);
router.post('/complete', recordComplete);
router.post('/watch-time', updateWatchTime);

// Video resume positions (used by CourseDetailPage)
router.post('/video-progress/save', saveVideoProgress);
router.get('/video-progress/get/:userId/:lessonId', getVideoProgress);

module.exports = router;
