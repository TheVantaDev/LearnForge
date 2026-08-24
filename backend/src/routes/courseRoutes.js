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
  optionalAuth,
  devDefaultAdmin,
} = require('../middleware/auth');

// NOTE: /search must be declared before /:id
router.get('/', getAllCourses);
router.get('/search', searchCourses);
router.get('/:id', getCourseById);

/**
 * Course write access.
 * - Development: optionalAuth + demo-admin fallback (matches the original
 *   Spring Boot SecurityConfig where course endpoints were permitted).
 * - Production: strict JWT auth + admin check.
 */
const courseWriteAccess =
  process.env.NODE_ENV === 'production'
    ? [requireAuth, requireAdmin]
    : [optionalAuth, devDefaultAdmin];

router.post('/', ...courseWriteAccess, createCourse);
router.put('/:id', ...courseWriteAccess, updateCourse);
router.delete('/:id', ...courseWriteAccess, deleteCourse);

const lessonRoutes = require('./lessonRoutes');

// Nested routes: /api/courses/:courseId/lessons
router.use('/:courseId/lessons', lessonRoutes);

module.exports = router;
