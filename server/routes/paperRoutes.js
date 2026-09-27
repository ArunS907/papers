const express = require('express');
const router = express.Router();
const { ensureAuthenticated } = require('../middleware/authMiddleware');
const paperController = require('../controllers/paperController');
const { verifyDoi } = require('../controllers/paperVerificationController');
const { searchRateLimit, doiRateLimit } = require('../middleware/externalRateLimit');

router.use(ensureAuthenticated);

router.post('/verify-doi', doiRateLimit, verifyDoi);
router.post('/', paperController.createPaper);
router.get('/', paperController.getMyPapers);
router.get('/search', searchRateLimit, paperController.searchPapers);
router.get('/:id', paperController.getPaperById);
router.put('/:id', paperController.updatePaper);
router.delete('/:id', paperController.deletePaper);

module.exports = router;
