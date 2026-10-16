const express = require('express');
const { ensureAuthenticated } = require('../middleware/authMiddleware');
const reminders = require('../controllers/reminderController');

const router = express.Router();
router.use(ensureAuthenticated);
router.get('/', reminders.list);
router.post('/', reminders.create);
router.put('/:id', reminders.update);
router.patch('/:id/complete', reminders.complete);
router.delete('/:id', reminders.remove);

module.exports = router;
