const { searchOpenAlex, normalizeOpenAlexWork } = require('./openAlexService');

async function searchAcademicPapers(query) {
  const rawResults = await searchOpenAlex(query, 10);
  return rawResults.map(normalizeOpenAlexWork);
}

module.exports = { searchAcademicPapers };