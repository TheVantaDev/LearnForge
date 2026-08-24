const router = require('express').Router();
const { getStreak, updateStreak } = require('../controllers/streakController');

router.post('/:userId/update', updateStreak);
router.get('/:userId', getStreak);

module.exports = router;
