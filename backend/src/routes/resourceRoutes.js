const router = require('express').Router({ mergeParams: true });
const {
  getResources,
  createResource,
  deleteResource,
} = require('../controllers/resourceController');

router.get('/', getResources);
router.post('/', createResource);
router.delete('/:resourceId', deleteResource);

module.exports = router;
