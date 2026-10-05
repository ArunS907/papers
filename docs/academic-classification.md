# Academic classification foundation

Personal `UserPaper.category` remains independent of shared
`Paper.academicClassification`. No taxonomy collection or backfill is used.

## Provider normalization

OpenAlex Works supplies `primary_topic` (including its domain, field and
subfield) and up to three ranked `topics`. See the
[OpenAlex Works attributes](https://help.openalex.org/data/works/attributes/).
The primary hierarchy must be complete and valid; otherwise classification is
omitted without rejecting the search result. The normalizer examines only the
first three additional topic entries, drops malformed/duplicate entries, and
omits invalid scores. The topics array follows the provider and may include the
primary topic; it is not three topics in addition to the primary.

Stored fields: `provider: openalex`, `method: work`, canonical work `sourceId`,
`domain`, `field`, `subfield`, `primaryTopic`, and `topics`. Taxonomy nodes contain
canonical HTTPS OpenAlex IDs and names (at most 200 characters); topic scores
are optional finite numbers from 0 through 1. Embedded schemas disable `_id`.
Existing papers need no migration and omit the field in API responses.

## Search-to-save trust boundary

The authenticated search service issues `classificationHandoff` only for valid
normalized classification. It uses HMAC-SHA-256, with a purpose-specific key
derived from the existing `SESSION_SECRET` under
`CogniShelf/OpenAlexClassification/v1`. The signature is bound to the authenticated
user ID (not included in the token). The token expires after 30 minutes and is
limited to 8,192 characters. Search responses use `Cache-Control: no-store`.

The token contains public classification, expiry/version fields, canonical DOI,
and a SHA-256 digest of title, authors and publication date. It is signed, not
encrypted; the browser treats it as opaque and never renders or decodes it.
It contains no secret, personal category, tags, notes or user ID. No new
environment variable is needed. Rotating SESSION_SECRET invalidates handoffs.

POST accepts only this handoff, never a client-supplied classification object,
OpenAlex source claim or externalId. Before decoding, signature type/length and
encoding are checked, with `timingSafeEqual` used for the signature. Decoded
fields, canonical taxonomy, time bounds and metadata binding are then checked.
Invalid, expired or mismatched handoffs are discarded, allowing the existing
paper creation workflow to continue without classification.

Whitespace trimming matches the existing form. Changes to title, authors or
publication date discard classification conservatively. Changing a nonempty DOI
also discards it. Explicitly removing the original DOI preserves classification,
including the existing DOI-error fallback. Personal edits do not invalidate it.
The existing Crossref verification, limiter and DOI compatibility/reuse policy
still apply. A newly created DOI-bearing Paper may therefore have source
`crossref` while its classification provider is `openalex`; DOI-free creation
retains source `manual`. These existing source/externalId semantics are unchanged.

Only newly created Papers receive classification. Reused or concurrently found
Papers are never enriched or overwritten. Ordinary library responses include
only stored classification; no handoff/signature is persisted or returned there.
Tokens can be retried by the same user for the same identity until expiry; they
do not bypass existing deduplication or introduce new DOI-free deduplication.

## Review lifecycle and future work

The existing review form holds the token in memory. Closing/resetting a form,
switching to manual add/search, selecting another result, or a successful save
clears/replaces it. Verification state resets for personal edits do not clear it.
Classification expresses provider taxonomy, not a new verification badge.

Covers, taxonomy UI/filters, enrichment of existing records and backfill remain
separate work. Users whose review expires can search again to obtain a fresh
handoff; saving without classification remains supported.

Tests use synthetic provider responses and a test-only secret, validate schemas
without connecting to MongoDB, and mock persistence. No live database or provider
request is required to run `node --test`.
