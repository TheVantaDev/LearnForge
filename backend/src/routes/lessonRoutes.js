const router = require('express').Router({ mergeParams: true });
const {
  getLessonsByCourse,
  getLessonById,
  createLesson,
  updateLesson,
  deleteLesson,
} = require('../controllers/lessonController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const resourceRoutes = require('./resourceRoutes');

router.get('/', getLessonsByCourse);
router.get('/:lessonId', getLessonById);

router.post('/', requireAuth, requireAdmin, createLesson);
router.put('/:lessonId', requireAuth, requireAdmin, updateLesson);
router.delete('/:lessonId', requireAuth, requireAdmin, deleteLesson);

// Nested routes: /api/courses/:courseId/lessons/:lessonId/resources
router.use('/:lessonId/resources', resourceRoutes);

module.exports = router;
