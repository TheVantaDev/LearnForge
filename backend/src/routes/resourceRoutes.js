const router = require('express').Router({ mergeParams: true });
const {
  getResources,
  createResource,
  deleteResource,
} = require('../controllers/resourceController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

router.get('/', getResources);
router.post('/', requireAuth, requireAdmin, createResource);
router.delete('/:resourceId', requireAuth, requireAdmin, deleteResource);

module.exports = router;
