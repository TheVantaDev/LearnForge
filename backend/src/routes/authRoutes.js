const router = require('express').Router();
const { optionalAuth } = require('../middleware/auth');
const { githubLogin, devLogin, getMe, logout } = require('../controllers/authController');

router.post('/github', githubLogin);
router.post('/dev-login', devLogin);
router.get('/me', optionalAuth, getMe);
router.post('/logout', logout);

module.exports = router;
