const { searchOpenAlex, searchOpenAlexPage, normalizeOpenAlexWork } = require('./openAlexService');
const { issueHandoff } = require('./classificationHandoff');

async function searchAcademicPapers(query, userId, { page } = {}) {
  if (page !== undefined && typeof searchOpenAlexPage === 'function') {
    const paged = await searchOpenAlexPage(query, { limit: 10, page });
    return {
      ...paged,
      results: paged.results.map(work => {
        const result = normalizeOpenAlexWork(work);
        const classificationHandoff = issueHandoff(result, userId);
        return { ...result, ...(classificationHandoff ? { classificationHandoff } : {}) };
      })
    };
  }
  const rawResults = await searchOpenAlex(query, 10, { page: 1 });
  return rawResults.map(work => {
    const result = normalizeOpenAlexWork(work);
    const classificationHandoff = issueHandoff(result, userId);
    return { ...result, ...(classificationHandoff ? { classificationHandoff } : {}) };
  });
}

module.exports = { searchAcademicPapers };
