# Controlled legacy academic classification

Run from the repository with existing dependencies installed:

```sh
node scripts/backfillAcademicClassification.js
node scripts/backfillAcademicClassification.js --apply
```

The first command is **dry-run** (also accepts `--dry-run`). Review its aggregate
report before explicitly using `--apply`. `--help` does not load environment values
or connect. No backfill runs on server startup or Library reads.

The CLI loads the existing repository `.env` without printing it and uses only
`MONGODB_URI` and the existing optional `OPENALEX_API_KEY`. It opens one maintenance
connection to that configured database, without starting Express, OAuth or the
session store. Automatic collection/index creation and Mongoose debug logging
are disabled. It uses the imported Paper model; no collection name is hardcoded.

## Match policy

1. A valid stored OpenAlex work ID is tried first only when `source` is `openalex`.
   The returned ID must agree. Source provenance alone is not proof of identity.
2. Otherwise (or on a genuine 404), look up the canonical DOI using the existing
   DOI normalizer. A returned DOI must agree, even during a later title fallback.
3. A title-search fallback requires a unique candidate with an exact normalized,
   informative title, the full normalized author list, and the same publication
   year. The provider must confirm a complete result set of fewer than ten records;
   full, truncated, missing-count or partially malformed pages are rejected because
   ambiguity could be hidden.

Every identifier match also requires the existing metadata comparison to report
positive title, author and year evidence. Disagreements, abbreviated/insufficient
metadata, malformed DOI, absent taxonomy, and ambiguous results stay unresolved.
An identifier disagreement never falls through to a weaker search. This deliberately
favors precision over coverage; it will not guarantee classification of every paper.
No category, notes, tags or personal fields are consulted or sent to OpenAlex.

The service uses [OpenAlex single-work/DOI lookups](https://help.openalex.org/api/get-single-entities/),
the existing authenticated headers and bounded JSON transport (2 MiB, 8 seconds,
redirects rejected). Requests are sequential, separated by 1.1 seconds. There are
no retries: any provider failure, including 429, halts further provider requests
for the run. Remaining Papers are counted as skipped. Rerun later after review;
merged IDs requiring redirects may need separate resolution.

## Persistence and report

The cursor reads only shared Paper identity/classification fields in batches of
100. A shared Paper is considered once, irrespective of its UserPaper links.
Only a genuinely absent `academicClassification` field is eligible; existing valid,
null, or malformed values are preserved. Apply mode uses one atomic conditional
`$set` of the validated classification. The condition rechecks both field absence
and original identity metadata, so concurrent enrichment/correction wins. No upsert,
new Paper, DOI normalization write, UserPaper write, or relationship change occurs.

The aggregate JSON report includes `scanned`, `alreadyClassified`, `legacyMissing`,
`existingInvalid`, `matched`, `skipped`, `providerFailures`, `wouldUpdate`, `updated`,
`concurrentSkipped`, `writeFailures` and `halted`. It contains no paper text, user
identifiers, credentials or connection details. Dry-run has zero write operations;
`wouldUpdate` counts eligible matches, not a guarantee of later updates.

Apply updates are per-Paper, not one collection-wide transaction. Earlier successful
updates remain if a later request fails. Write failures stop further enrichment and
are not retried automatically; an ambiguous write outcome requires review. A halted
run exits nonzero. Normal rendering picks up persisted classification on the next
paper load; no cover migration is needed.
