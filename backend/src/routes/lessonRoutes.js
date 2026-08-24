const router = require('express').Router({ mergeParams: true });
const {
  getLessonsByCourse,
  getLessonById,
  createLesson,
  updateLesson,
  deleteLesson,
} = require('../controllers/lessonController');

const resourceRoutes = require('./resourceRoutes');

router.get('/', getLessonsByCourse);
router.get('/:lessonId', getLessonById);

router.post('/', createLesson);
router.put('/:lessonId', updateLesson);
router.delete('/:lessonId', deleteLesson);

// Nested routes: /api/courses/:courseId/lessons/:lessonId/resources
router.use('/:lessonId/resources', resourceRoutes);

module.exports = router;
