const router = require('express').Router();
const {
  getMetrics,
  simulateTrafficSpike,
} = require('../controllers/metricsController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

router.get('/metrics', requireAuth, requireAdmin, getMetrics);
router.post('/simulate-spike', requireAuth, requireAdmin, simulateTrafficSpike);

module.exports = router;
