# Manual metadata comparison (Phase 2)

This is candidate comparison, not authentication of a publication and not a
permission to change saved metadata. No input is changed or persisted.

## Existing representations and API

The add/review form sends `title`, `author` and `publicationDate` strings.
Creation splits the comma-separated `author` into `Paper.authors: string[]`.
The Paper schema keeps publication dates as free-text strings. Crossref returns
`title`, `authors: string[]`, and a date string of available precision.

`POST /api/papers/verify-doi` still accepts `{ "doi": "..." }` with the exact
Phase 1 resolved envelope. Optional `manualMetadata` accepts only `title`
(string, 2000 characters), `authors` (50 strings, 200 characters each), and
`publicationDate` (string, 64 characters). All are optional; empty strings/lists
are neutral. Invalid types, control characters and unexpected keys receive 400
before any external request. Dates are not newly constrained in the save flow.

Authors deliberately use the schema/Crossref array representation. Each string
is one person, so `"Family, Given"` is unambiguous here. A later frontend must
adapt the form's existing comma-separated input without claiming ambiguous
fragments are complete names. No form changes are included in Phase 2.

## Evidence rules

- **Titles:** NFKC Unicode normalization, lowercase, collapse whitespace, remove
  common quotation/apostrophe marks, and replace other Unicode punctuation
  (including dashes) with spaces. Retain all words, numbers and mathematical
  symbols; no stemming, stop-word removal, translation or accent stripping.
  Only equal normalized strings with at least four distinct alphanumeric tokens and 20
  characters are strong matches. Short/generic titles remain insufficient even
  when equal. Multiset token Dice overlap (twice shared token occurrences divided
  by total occurrences) supplies a diagnostic score. A score below 0.20 is a
  conflict only when both titles meet the information minimum and neither is a
  token subset of the other. All other non-equal titles are insufficient, even
  score 1 for reordered words. Truncation/subsets are never automatically accepted.
  These intentionally conservative thresholds avoid fuzzy acceptance of a title
  with a changed negation, dose, word order or subtitle. Scores are not probabilities.
- **Authors:** NFKD, remove combining accents, normalize case, punctuation and
  whitespace. Interpret one comma as Family, Given; otherwise assume Given Family.
  The last family token must have at least two letters. Match the identified
  family name (the final whitespace-delimited chunk, preserving hyphenated parts,
  or the explicit family name before a comma) and first given name/initial.
  Identical remaining name tokens also accommodate spaces versus hyphens.
  A shared final token alone does not match different compound surnames.
  Matching family names require matching given names or a compatible given initial.
  At least one such pair supports a match; `matchedCount` counts matched manual
  entries and does not claim the complete lists are equal. Order is irrelevant.
  Reliable names on both sides with no surname overlap conflict. Same surnames
  with incompatible given names, mononyms, initials-only names, multiple commas
  and `et al.` forms remain insufficient when no reliable pair matches.
- **Years:** Extract one distinct standalone four-digit year (1000–9999) from
  the bounded free text. Multiple distinct years, no recognizable year, or invalid
  calendar components in ISO `YYYY-MM`/`YYYY-MM-DD` are insufficient when supplied.
  Other free text is year-only evidence, not full calendar-date validation.
  Equal years match, a one-year difference is insufficient, and larger differences
  conflict. Missing optional dates are neutral; dates are never changed.
- Candidate fields exceeding the same bounds or having unusable types are
  insufficient rather than truncated and compared. Missing optional candidate
  fields are neutral. Normalized strings/names are not included in the response.

## Overall decision matrix

1. Any field conflict makes the overall result `conflict`; other scores cannot
   cancel it. In particular, resolving the DOI cannot override a title conflict.
2. A strong title match with no conflict or insufficient field is `consistent`.
   Optional missing authors/year are neutral. Matching authors/year reinforce it.
3. Otherwise return `insufficient`. This includes no title, short titles, fuzzy
   titles, ambiguous supplied names/dates, and one-year differences.

The top-level resolution status stays `resolved`; the optional `comparison`
contains `status`, field evidence, and stable reason codes. Reasons include
`title_mismatch`, `title_ambiguous`, `author_mismatch`, `author_ambiguous`,
`publication_year_mismatch`, `publication_year_close`,
`publication_year_ambiguous`, `insufficient_manual_metadata`, and
`insufficient_candidate_metadata`. The comparator contains no final UI prose.

## Deliberate limitations

Name order varies across cultures; suffixes, compound surnames, transliteration,
institutions, and common names cannot establish personal identity here. Token
overlap cannot establish semantic equivalence. A missing title is never enough
for automatic consistency, even if authors/year match. These outcomes must not
block saving in a later integration. No title search, UI, automatic replacement,
verification persistence, or changes to existing saving/deduplication are included.
