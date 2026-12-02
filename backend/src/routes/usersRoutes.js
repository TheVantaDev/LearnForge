const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const {
  getUser,
  updateUser,
  changePassword,
  deleteUser,
} = require('../controllers/usersController');

router.get('/:userId', requireAuth, getUser);
router.put('/:userId', requireAuth, updateUser);
router.post('/:userId/change-password', requireAuth, changePassword);
router.delete('/:userId', requireAuth, deleteUser);

module.exports = router;
