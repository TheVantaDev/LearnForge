const router = require('express').Router();
const {
  getUserRecommendations,
  refreshUserRecommendations,
} = require('../controllers/recommendationController');

// Static segment before dynamic params
router.get('/user/:userId', getUserRecommendations);
router.post('/:userId/refresh', refreshUserRecommendations);

module.exports = router;
