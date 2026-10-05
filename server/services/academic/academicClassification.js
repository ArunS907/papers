// OpenAlex work topics, not the independent personal Category on UserPaper.
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const patterns = { work: /^W[1-9]\d{0,19}$/i, topic: /^T[1-9]\d{0,11}$/i,
  domain: /^domains\/[1-4]$/i, field: /^fields\/[1-9]\d{0,4}$/i,
  subfield: /^subfields\/[1-9]\d{0,5}$/i };

function normalizeId(value, kind) {
  if (typeof value !== 'string' || value.length > 100) return undefined;
  const id = value.trim().replace(/^https:\/\/openalex\.org\//i, '');
  if (!patterns[kind].test(id)) return undefined;
  return 'https://openalex.org/' + (kind === 'work' || kind === 'topic' ? id.toUpperCase() : id.toLowerCase());
}

function taxonomyNode(value, kind) {
  if (!object(value)) return undefined;
  const id = normalizeId(value.id, kind);
  const name = value.display_name;
  if (!id || typeof name !== 'string' || !name.trim() || name.length > 200 || /[\u0000-\u001f\u007f]/u.test(name)) return undefined;
  const node = { id, name: name.trim() };
  if (kind === 'topic' && typeof value.score === 'number' && Number.isFinite(value.score) && value.score >= 0 && value.score <= 1) node.score = value.score;
  return node;
}

function normalizeClassification(work) {
  if (!object(work) || !object(work.primary_topic)) return undefined;
  const sourceId = normalizeId(work.id, 'work');
  const primary = work.primary_topic;
  const domain = taxonomyNode(primary.domain, 'domain');
  const field = taxonomyNode(primary.field, 'field');
  const subfield = taxonomyNode(primary.subfield, 'subfield');
  const primaryTopic = taxonomyNode(primary, 'topic');
  if (!sourceId || !domain || !field || !subfield || !primaryTopic) return undefined;
  const topics = Array.isArray(work.topics) ? work.topics.slice(0, 3).map(topic => taxonomyNode(topic, 'topic')).filter(Boolean) : [];
  return { provider: 'openalex', method: 'work', sourceId, domain, field, subfield, primaryTopic,
    topics: topics.filter((topic, index) => topics.findIndex(other => other.id === topic.id) === index) };
}

const keys = (value, allowed) => object(value) && Object.keys(value).every(key => allowed.includes(key));
function validNode(value, kind) {
  if (!keys(value, kind === 'topic' ? ['id', 'name', 'score'] : ['id', 'name'])) return false;
  const normalized = taxonomyNode({ id: value.id, display_name: value.name, score: value.score }, kind);
  return !!normalized && normalized.id === value.id && normalized.name === value.name &&
    (!Object.hasOwn(value, 'score') || (typeof value.score === 'number' && normalized.score === value.score));
}

function validClassification(value) {
  return keys(value, ['provider', 'method', 'sourceId', 'domain', 'field', 'subfield', 'primaryTopic', 'topics']) &&
    value.provider === 'openalex' && value.method === 'work' && typeof value.sourceId === 'string' &&
    normalizeId(value.sourceId, 'work') === value.sourceId &&
    validNode(value.domain, 'domain') && validNode(value.field, 'field') && validNode(value.subfield, 'subfield') &&
    validNode(value.primaryTopic, 'topic') && Array.isArray(value.topics) && value.topics.length <= 3 &&
    value.topics.every(topic => validNode(topic, 'topic')) && new Set(value.topics.map(topic => topic.id)).size === value.topics.length;
}

module.exports = { normalizeClassification, validClassification, normalizeId };
