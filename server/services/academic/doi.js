const MAX_DOI_INPUT_LENGTH = 2048;

class InvalidDoiError extends Error {
  constructor() {
    super('Provide a valid DOI (maximum 2048 characters).');
    this.name = 'InvalidDoiError';
  }
}

function normalizeDoi(input) {
  if (typeof input !== 'string' || input.length > MAX_DOI_INPUT_LENGTH) {
    throw new InvalidDoiError();
  }
  let doi = input.trim();
  const resolverPrefix = /^https?:\/\/(?:dx\.)?doi\.org\//i;
  if (resolverPrefix.test(doi)) {
    doi = doi.replace(resolverPrefix, '');
    // Query/fragment delimiters in resolver URLs must be percent-encoded
    // when they are part of the DOI, rather than URL parameters.
    if (/[?#]/.test(doi)) throw new InvalidDoiError();
    try {
      doi = decodeURIComponent(doi);
    } catch {
      throw new InvalidDoiError();
    }
  } else {
    doi = doi.replace(/^doi:\s*/i, '');
  }

  // Bound the work above, preserve suffix punctuation/Unicode, and reject
  // whitespace, controls, and unpaired surrogates before URL encoding.
  if (!/^10\.\d{4,9}(?:\.\d+)*\/.+$/u.test(doi) || /[\s\p{C}]/u.test(doi)) {
    throw new InvalidDoiError();
  }
  // DOI equivalence folds ASCII case only, not arbitrary Unicode characters.
  return doi.replace(/[A-Z]/g, letter => letter.toLowerCase());
}

module.exports = { normalizeDoi, InvalidDoiError };
