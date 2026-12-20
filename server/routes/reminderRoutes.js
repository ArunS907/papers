const express = require('express');
const { ensureResearchAuthenticated } = require('../middleware/authMiddleware');
const { requireResearchIdentity } = require('../middleware/identityContext');
const reminders = require('../controllers/reminderController');

const router = express.Router();
router.use(ensureResearchAuthenticated, requireResearchIdentity);
router.get('/', reminders.list);
router.post('/', reminders.create);
router.put('/:id', reminders.update);
router.patch('/:id/complete', reminders.complete);
router.patch('/:id/reopen', reminders.reopen);
router.delete('/:id', reminders.remove);

module.exports = router;
