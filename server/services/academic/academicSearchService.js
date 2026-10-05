const { searchOpenAlex, normalizeOpenAlexWork } = require('./openAlexService');
const { issueHandoff } = require('./classificationHandoff');

async function searchAcademicPapers(query, userId) {
  const rawResults = await searchOpenAlex(query, 10);
  return rawResults.map(work => {
    const result = normalizeOpenAlexWork(work);
    const classificationHandoff = issueHandoff(result, userId);
    return { ...result, ...(classificationHandoff ? { classificationHandoff } : {}) };
  });
}

module.exports = { searchAcademicPapers };
