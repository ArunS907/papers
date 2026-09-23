const { InvalidDoiError } = require('../services/academic/doi');
const { lookupCrossrefDoi, CrossrefError } = require('../services/academic/crossrefService');
const { compareMetadata, validateManualMetadata, InvalidManualMetadataError } = require('../services/academic/metadataComparison');

exports.verifyDoi = async (req, res) => {
  if (!req.is('application/json') || !req.body || typeof req.body !== 'object' ||
      Array.isArray(req.body) || Object.keys(req.body).some(key => !['doi', 'manualMetadata'].includes(key)) ||
      !Object.hasOwn(req.body, 'doi')) {
    return res.status(400).json({ success: false, status: 'invalid_input', error: 'Send a JSON object containing only doi.' });
  }
  try {
    const hasManualMetadata = Object.hasOwn(req.body, 'manualMetadata');
    if (hasManualMetadata) validateManualMetadata(req.body.manualMetadata);
    const metadata = await lookupCrossrefDoi(req.body.doi);
    // Keep DOI-only responses unchanged; resolution is distinct from comparison.
    const result = { success: true, status: 'resolved', metadata };
    if (hasManualMetadata) result.comparison = compareMetadata(req.body.manualMetadata, metadata);
    return res.json(result);
  } catch (err) {
    if (err instanceof InvalidDoiError || err instanceof InvalidManualMetadataError) {
      return res.status(400).json({ success: false, status: 'invalid_input', error: err.message });
    }
    if (err instanceof CrossrefError) {
      return res.status(err.httpStatus).json({ success: false, status: err.status, error: err.message });
    }
    return res.status(500).json({ success: false, status: 'error', error: 'Could not verify the DOI.' });
  }
};
