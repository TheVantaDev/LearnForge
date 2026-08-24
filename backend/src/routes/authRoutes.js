const router = require('express').Router();
const { optionalAuth } = require('../middleware/auth');
const { githubLogin, getMe, logout } = require('../controllers/authController');

router.post('/github', githubLogin);
router.get('/me', optionalAuth, getMe);
router.post('/logout', logout);

module.exports = router;
