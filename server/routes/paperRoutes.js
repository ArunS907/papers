const express = require('express');
const router = express.Router();
const { ensureResearchAuthenticated } = require('../middleware/authMiddleware');
const { requireResearchIdentity } = require('../middleware/identityContext');
const paperController = require('../controllers/paperController');
const { verifyDoi } = require('../controllers/paperVerificationController');
const { searchRateLimit, doiRateLimit } = require('../middleware/externalRateLimit');

router.use(ensureResearchAuthenticated, requireResearchIdentity);

router.post('/verify-doi', doiRateLimit, verifyDoi);
router.post('/', paperController.createPaper);
router.get('/', paperController.getMyPapers);
router.get('/search', searchRateLimit, paperController.searchPapers);
router.get('/:id', paperController.getPaperById);
router.put('/:id', paperController.updatePaper);
router.patch('/:id/metadata-overrides', paperController.updatePaperMetadataOverrides);
router.delete('/:id/metadata-overrides', paperController.resetPaperMetadataOverrides);
router.delete('/:id', paperController.deletePaper);

module.exports = router;
