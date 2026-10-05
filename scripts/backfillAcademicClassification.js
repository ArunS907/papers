const path = require('node:path');
const { backfillClassification, PROJECTION } = require('../server/services/academic/classificationBackfill');

function parseArgs(args) {
  if (args.length === 0 || args.length === 1 && args[0] === '--dry-run') return { apply: false };
  if (args.length === 1 && args[0] === '--apply') return { apply: true };
  if (args.length === 1 && args[0] === '--help') return { help: true };
  throw new Error('Use no arguments (dry-run), --dry-run, --apply, or --help.');
}

async function main(args = process.argv.slice(2)) {
  let options;
  try { options = parseArgs(args); } catch (error) { console.error(error.message); return 1; }
  if (options.help) {
    console.log('Usage: node scripts/backfillAcademicClassification.js [--dry-run|--apply]\nDefaults to dry-run. Uses the configured CogniShelf database. Outputs aggregate counts only.');
    return 0;
  }
  // Use the repository's existing configuration, regardless of the caller's cwd.
  // Do not print dotenv results, configuration, documents, or raw error objects.
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  if (!process.env.MONGODB_URI?.trim()) { console.error('Missing MONGODB_URI configuration.'); return 1; }
  const mongoose = require('mongoose');
  mongoose.set('autoCreate', false);
  mongoose.set('autoIndex', false);
  mongoose.set('debug', false);
  const Paper = require('../server/models/Paper');
  let cursor;
  try {
    await mongoose.connect(process.env.MONGODB_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
    cursor = Paper.find({}).select(PROJECTION).sort({ _id: 1 }).lean().cursor({ batchSize: 100 });
    const report = await backfillClassification({ papers: cursor, apply: options.apply,
      updateOne: (...parameters) => Paper.updateOne(...parameters) });
    console.log(JSON.stringify({ mode: options.apply ? 'apply' : 'dry-run', ...report }, null, 2));
    return report.halted ? 1 : 0;
  } catch {
    console.error('Backfill stopped because a database operation failed. No automatic retry; review before rerunning.');
    return 1;
  } finally {
    try { if (cursor) await cursor.close(); } catch { /* No raw database diagnostics. */ }
    try { await mongoose.disconnect(); } catch { /* No raw database diagnostics. */ }
  }
}

if (require.main === module) main().then(code => { process.exitCode = code; }).catch(() => {
  console.error('Backfill stopped. No automatic retry.'); process.exitCode = 1;
});
module.exports = { parseArgs, main };
