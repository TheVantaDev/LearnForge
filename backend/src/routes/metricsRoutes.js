const router = require('express').Router();
const {
  getMetrics,
  simulateTrafficSpike,
} = require('../controllers/metricsController');

router.get('/metrics', getMetrics);
router.post('/simulate-spike', simulateTrafficSpike);

module.exports = router;
