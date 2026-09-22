const { InvalidDoiError } = require('../services/academic/doi');
const { lookupCrossrefDoi, CrossrefError } = require('../services/academic/crossrefService');

exports.verifyDoi = async (req, res) => {
  if (!req.is('application/json') || !req.body || typeof req.body !== 'object' ||
      Array.isArray(req.body) || Object.keys(req.body).length !== 1 ||
      !Object.hasOwn(req.body, 'doi')) {
    return res.status(400).json({ success: false, status: 'invalid_input', error: 'Send a JSON object containing only doi.' });
  }
  try {
    const metadata = await lookupCrossrefDoi(req.body.doi);
    // "resolved" means a Crossref candidate exists, not that manually entered
    // title/author/year information has been compared or verified.
    return res.json({ success: true, status: 'resolved', metadata });
  } catch (err) {
    if (err instanceof InvalidDoiError) {
      return res.status(400).json({ success: false, status: 'invalid_input', error: err.message });
    }
    if (err instanceof CrossrefError) {
      return res.status(err.httpStatus).json({ success: false, status: err.status, error: err.message });
    }
    return res.status(500).json({ success: false, status: 'error', error: 'Could not verify the DOI.' });
  }
};
