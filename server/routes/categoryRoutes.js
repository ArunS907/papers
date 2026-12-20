const express = require('express');
const router = express.Router();
const { ensureResearchAuthenticated } = require('../middleware/authMiddleware');
const { requireResearchIdentity } = require('../middleware/identityContext');
const categoryController = require('../controllers/categoryController');

router.use(ensureResearchAuthenticated, requireResearchIdentity);

router.get('/', categoryController.getMyCategories);
router.post('/', categoryController.saveCategory);
router.put('/:name', categoryController.updateCategory);
router.delete('/:name', categoryController.deleteCategory);

module.exports = router;
