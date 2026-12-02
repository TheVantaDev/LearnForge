const router = require('express').Router();
const {
  getAllCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse,
  searchCourses,
} = require('../controllers/courseController');
const {
  requireAuth,
  requireAdmin,
} = require('../middleware/auth');

// NOTE: /search must be declared before /:id
router.get('/', getAllCourses);
router.get('/search', searchCourses);
router.get('/:id', getCourseById);

const courseWriteAccess = [requireAuth, requireAdmin];

router.post('/', ...courseWriteAccess, createCourse);
router.put('/:id', ...courseWriteAccess, updateCourse);
router.delete('/:id', ...courseWriteAccess, deleteCourse);

const lessonRoutes = require('./lessonRoutes');

// Nested routes: /api/courses/:courseId/lessons
router.use('/:courseId/lessons', lessonRoutes);

module.exports = router;
