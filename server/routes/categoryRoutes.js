const express = require('express');
const router = express.Router();
const { ensureAuthenticated } = require('../middleware/authMiddleware');
const categoryController = require('../controllers/categoryController');

router.use(ensureAuthenticated);

router.get('/', categoryController.getMyCategories);
router.post('/', categoryController.saveCategory);
router.put('/:name', categoryController.updateCategory);
router.delete('/:name', categoryController.deleteCategory);

module.exports = router;