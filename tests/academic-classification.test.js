// Offline only: synthetic provider records, a test-only secret, and mocked DB I/O.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { normalizeOpenAlexWork } = require('../server/services/academic/openAlexService');
const classification = require('../server/services/academic/academicClassification');
const handoff = require('../server/services/academic/classificationHandoff');
const doiTools = require('../server/services/academic/doi');
const comparison = require('../server/services/academic/metadataComparison');
const Paper = require('../server/models/Paper');
const USER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const options = { secret: 'synthetic-test-secret-not-a-deployment-value', now: 1000000 };
const copy = value => JSON.parse(JSON.stringify(value));
const topic = (id = 'T123', score = 0.9) => ({ id, display_name: 'Cellular senescence', score,
  domain: { id: 'https://openalex.org/domains/1', display_name: 'Life Sciences' },
  field: { id: 'fields/13', display_name: 'Biochemistry, Genetics and Molecular Biology' },
  subfield: { id: 'subfields/1312', display_name: 'Molecular Biology' } });
const work = { id: 'https://openalex.org/W123', title: 'Cellular senescence and molecular mechanisms of aging',
  authorships: [{ author: { display_name: 'Ada Researcher' } }], publication_year: 2024,
  doi: 'https://doi.org/10.1234/aging', primary_topic: topic(),
  topics: [topic(), topic('T124', 0.8), topic('T125', 0.7), topic('T126', 0.6)] };
const normalized = normalizeOpenAlexWork(work);
const academic = normalized.academicClassification;
const metadata = { title: normalized.title, authors: [normalized.author], publicationDate: normalized.publicationDate };
const body = { title: normalized.title, author: normalized.author, publicationDate: normalized.publicationDate,
  doi: normalized.doi, category: 'Longevity', readingStatus: 'to-read', tags: 'personal', notes: 'Private fixture' };
const token = () => handoff.issueHandoff(normalized, USER, options);
const read = (value, overrides = {}) => handoff.readHandoff(value, USER, metadata, body.doi, { ...options, ...overrides });

function load(file, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    module, exports: module.exports, console: { error() {} }, require(name) {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency ${name}`);
      return dependencies[name];
    }
  });
  return module.exports;
}

test('OpenAlex primary hierarchy is canonical, bounded to three topics, and independent of Category', () => {
  assert.equal(academic.provider, 'openalex'); assert.equal(academic.method, 'work');
  assert.equal(academic.sourceId, 'https://openalex.org/W123');
  assert.deepEqual(academic.domain, { id: 'https://openalex.org/domains/1', name: 'Life Sciences' });
  assert.equal(academic.field.id, 'https://openalex.org/fields/13');
  assert.equal(academic.field.name, work.primary_topic.field.display_name);
  assert.equal(academic.subfield.id, 'https://openalex.org/subfields/1312');
  assert.equal(academic.subfield.name, 'Molecular Biology');
  assert.deepEqual(academic.primaryTopic, { id: 'https://openalex.org/T123', name: 'Cellular senescence', score: 0.9 });
  assert.equal(academic.topics.length, 3); assert.equal(classification.validClassification(academic), true);
  assert.equal(Object.hasOwn(normalized, 'category'), false);
  assert.equal(classification.normalizeId(' https://OPENALEX.org/w123 ', 'work'), academic.sourceId);
});

for (const primary_topic of [undefined, null, [], {}, 'topic', { ...topic(), domain: null },
  { ...topic(), field: { id: 'https://evil.invalid/fields/13', display_name: 'Bad' } },
  { ...topic(), subfield: { id: 'subfields/1312', display_name: 'x'.repeat(201) } },
  { ...topic(), id: 'T123?secret=bad' }]) {
  test('missing or malformed primary hierarchy omits classification without breaking search metadata', () => {
    const result = normalizeOpenAlexWork({ ...work, primary_topic });
    assert.equal(result.title, normalized.title); assert.equal(result.doi, normalized.doi);
    assert.equal(Object.hasOwn(result, 'academicClassification'), false);
  });
}

for (const score of [NaN, Infinity, -1, 1.01, '0.5', {}, null]) test('invalid provider score is omitted, never persisted as a score', () => {
  const result = normalizeOpenAlexWork({ ...work, primary_topic: topic('T123', score), topics: [topic('T124', score), null, {}] });
  assert.equal(Object.hasOwn(result.academicClassification.primaryTopic, 'score'), false);
  assert.equal(result.academicClassification.topics.length, 1);
  assert.equal(Object.hasOwn(result.academicClassification.topics[0], 'score'), false);
});

test('bad work IDs, malformed topic arrays, duplicate topics, and literal names are handled safely', () => {
  for (const id of [null, {}, 'https://user:secret@openalex.org/W1', 'https://openalex.org/W1/other', 'W' + '1'.repeat(30)]) {
    assert.equal(normalizeOpenAlexWork({ ...work, id }).academicClassification, undefined);
  }
  assert.deepEqual(normalizeOpenAlexWork({ ...work, topics: {} }).academicClassification.topics, []);
  assert.equal(normalizeOpenAlexWork({ ...work, topics: [topic(), topic()] }).academicClassification.topics.length, 1);
  const literal = normalizeOpenAlexWork({ ...work, primary_topic: { ...topic(), display_name: '<b>Topic</b>' } });
  assert.equal(literal.academicClassification.primaryTopic.name, '<b>Topic</b>');
});

test('signed handoff is bounded, carries no private fields, binds user and identity, and allows DOI removal', () => {
  const signed = token(); assert.ok(signed.length <= handoff.MAX_TOKEN_LENGTH);
  assert.deepEqual(read(signed), academic);
  const payload = JSON.parse(Buffer.from(signed.split('.')[0], 'base64url'));
  assert.equal(Object.hasOwn(payload, 'notes'), false); assert.equal(Object.hasOwn(payload, 'userId'), false);
  assert.equal(Object.hasOwn(payload, 'secret'), false);
  assert.equal(handoff.readHandoff(signed, OTHER, metadata, body.doi, options), undefined);
  for (const patch of [{title: 'A different paper'}, {authors: ['Other Author']}, {publicationDate:'1999'}]) {
    assert.equal(handoff.readHandoff(signed, USER, {...metadata,...patch}, body.doi, options), undefined);
  }
  assert.equal(handoff.readHandoff(signed, USER, metadata, '10.1234/other', options), undefined);
  assert.deepEqual(handoff.readHandoff(signed, USER, metadata, undefined, options), academic);
});

test('tampering, truncation, invalid encoding, excessive size, expiry, and secret rotation fail closed', () => {
  const signed = token(), [encoded, signature] = signed.split('.');
  const tampered = copy(academic); tampered.domain.name = 'Forged';
  const payload = JSON.parse(Buffer.from(encoded, 'base64url')); payload.classification = tampered;
  for (const bad of [null, {}, [], 5, '', 'x'.repeat(8193), signed.slice(0,-3), encoded + '.!' + signature,
    Buffer.from(JSON.stringify(payload)).toString('base64url') + '.' + signature]) assert.equal(read(bad), undefined);
  assert.equal(read(signed, { now: options.now + handoff.TTL_MS }), undefined);
  assert.equal(read(signed, { now: options.now - 1 }), undefined);
  assert.equal(read(signed, { secret: 'rotated' }), undefined);
  assert.equal(handoff.issueHandoff(normalized, USER, { ...options, secret: '' }), undefined);
});

test('even correctly signed malformed payloads are rejected by strict decoding validation', () => {
  const original = JSON.parse(Buffer.from(token().split('.')[0], 'base64url'));
  const sign = value => {
    const encoded = Buffer.from(JSON.stringify(value)).toString('base64url');
    const key = crypto.createHmac('sha256', options.secret).update('CogniShelf/OpenAlexClassification/v1').digest();
    return encoded + '.' + crypto.createHmac('sha256', key).update(USER + '\0' + encoded).digest('base64url');
  };
  for (const patch of [{extra:'bad'}, {v:2}, {expiresAt:original.expiresAt+1}, {doi:'bad'}, {fingerprint:5},
    {classification:{...academic,sourceId:'W123'}}, {classification:{...academic,topics:Array(4).fill(academic.primaryTopic)}},
    {classification:{...academic,primaryTopic:{...academic.primaryTopic,score:'0.5'}}},
    {classification:{...academic,domain:{...academic.domain,unexpected:'bad'}}}]) {
    assert.equal(read(sign({...original,...patch})), undefined);
  }
});

test('optional Mongoose taxonomy subdocuments validate offline without nested IDs or migration', () => {
  const legacy = new Paper({title:'Legacy',authors:['Author']});
  assert.equal(legacy.validateSync(), undefined); assert.equal(legacy.toObject().academicClassification, undefined);
  const document = new Paper({title:body.title,authors:metadata.authors,academicClassification:academic});
  assert.equal(document.validateSync(), undefined);
  assert.deepEqual(document.toObject().academicClassification, academic);
  for (const invalid of [{...academic,topics:Array(4).fill(academic.primaryTopic)},
    {...academic,sourceId:'not-openalex'}, {...academic,primaryTopic:{...academic.primaryTopic,score:2}}]) {
    assert.ok(new Paper({title:'Invalid',authors:['Author'],academicClassification:invalid}).validateSync());
  }
});

function fixture({ existing, now = options.now, conflict = false } = {}) {
  const writes = [], entries = [], events = [];
  const identity = load('server/services/academic/paperIdentity.js', {
    './doi': doiTools, './metadataComparison': comparison,
    './classificationHandoff': { readHandoff: (...args) => handoff.readHandoff(...args, { ...options, now }) }
  });
  const search = load('server/services/academic/academicSearchService.js', {
    './openAlexService': { searchOpenAlex: async () => [work, {...work,primary_topic:null}], normalizeOpenAlexWork },
    './classificationHandoff': { issueHandoff: (...args) => handoff.issueHandoff(...args, options) }
  });
  const controller = load('server/controllers/paperController.js', {
    '../services/academic/paperIdentity':identity, '../services/academic/academicSearchService':search,
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/doi':doiTools, '../services/academic/metadataComparison':comparison,
    '../middleware/externalRateLimit': { newDoiRateLimit(req,res,next) { events.push('limit'); next(); } },
    '../services/academic/crossrefService': { async lookupCrossrefDoi() {
      events.push('crossref'); return {...metadata,doi:body.doi,...(conflict?{title:'Medieval pottery and archaeology in ancient history'}:{})};
    } },
    '../models/Paper': {
      find() { events.push('paper-read'); return {sort:async()=>existing?[existing]:[]}; },
      async create(data) { events.push('paper-write'); writes.push(copy(data)); return {...data,_id:'paper-new'}; }
    },
    '../models/UserPaper': {
      findOne(query) {
        const entry = entries.find(e => e.userId === query.userId && (!query._id || e._id === query._id));
        return { then: resolve => resolve(query._id ? entry : null), populate: async () => entry && {...entry,paperId:existing || {...writes[0],_id:'paper-new'},save:async()=>{}} };
      },
      find() { return {sort:()=>({populate:async()=>entries.map(entry=>({...entry,paperId:existing || {...writes[0],_id:'paper-new'}}))})}; },
      async create(data) { const entry = {...data,_id:'111111111111111111111111'}; entries.push(entry); return entry; }
    }
  });
  async function call(method, input = {}, user = USER) {
    const res = {code:200,headers:{},set(k,v){this.headers[k]=v;return this;},status(c){this.code=c;return this;},json(v){this.body=copy(v);return this;}};
    await controller[method]({body:input,user:{_id:user},query:method==='searchPapers'?{q:'fixture'}:{},params:{id:'111111111111111111111111'}},res);
    return res;
  }
  return {call,writes,entries,events};
}

test('trusted search → save persists classification only on a new Paper and shapes every library response', async () => {
  const f = fixture(); const search = await f.call('searchPapers');
  assert.equal(search.headers['Cache-Control'], 'no-store');
  assert.ok(search.body[0].classificationHandoff); assert.equal(search.body[1].classificationHandoff, undefined);
  const saved = await f.call('createPaper',{...body,classificationHandoff:search.body[0].classificationHandoff});
  assert.equal(saved.code,201); assert.deepEqual(saved.body.academicClassification,academic);
  assert.deepEqual(f.events,['paper-read','limit','crossref','paper-read','paper-write']);
  assert.equal(f.writes[0].source,'crossref'); assert.equal(f.writes[0].externalId,undefined);
  assert.equal(f.entries[0].category,'Longevity'); assert.equal(f.entries[0].personalNotes,body.notes);
  for (const method of ['getMyPapers','getPaperById','updatePaper']) {
    const result = await f.call(method,method==='updatePaper'?{category:'Personal'}:{});
    assert.deepEqual((Array.isArray(result.body)?result.body[0]:result.body).academicClassification,academic);
    assert.ok(!JSON.stringify(result.body).includes('classificationHandoff'));
  }
  assert.ok(!JSON.stringify(f.writes).includes('classificationHandoff'));
});

test('DOI-free handoff save skips Crossref; missing, expired, tampered or mismatched handoffs safely omit taxonomy', async () => {
  const f = fixture(); const saved = await f.call('createPaper',{...body,doi:'',classificationHandoff:token()});
  assert.equal(saved.code,201); assert.deepEqual(f.writes[0].academicClassification,academic);
  assert.deepEqual(f.events,['paper-write']); assert.equal(f.writes[0].source,'manual');
  for (const [input,config] of [[{...body,doi:''},{}], [{...body,doi:'',classificationHandoff:token()},{now:options.now+handoff.TTL_MS}],
    [{...body,doi:'',classificationHandoff:token()+'x'},{}], [{...body,doi:'',title:'Different paper',classificationHandoff:token()},{}]]) {
    const other = fixture(config); const result = await other.call('createPaper',input);
    assert.equal(result.code,201); assert.equal(other.writes[0].academicClassification,undefined);
    assert.equal((await other.call('getPaperById')).body.academicClassification,undefined);
  }
});

test('arbitrary client taxonomy/provider claims remain rejected even alongside a valid handoff', async () => {
  for (const claim of [{academicClassification:academic},{source:'openalex'},{externalId:work.id}]) {
    const f=fixture(); const result=await f.call('createPaper',{...body,...claim,classificationHandoff:token()});
    assert.equal(result.code,400); assert.deepEqual(f.events,[]); assert.equal(f.entries.length,0);
  }
});

test('reused Paper stays unchanged, and handoffs cannot bypass Crossref conflicts or cross-user binding', async () => {
  for (const stored of [undefined,{...academic,primaryTopic:{...academic.primaryTopic,name:'Existing taxonomy'}}]) {
    const existing=Object.freeze({_id:'existing',...metadata,doi:body.doi,source:'manual',...(stored?{academicClassification:stored}:{})});
    const f=fixture({existing}); const result=await f.call('createPaper',{...body,classificationHandoff:token()});
    assert.equal(result.code,201); assert.deepEqual(result.body.academicClassification,stored);
    assert.equal(f.writes.length,0); assert.deepEqual(f.events,['paper-read']);
  }
  const conflict=fixture({conflict:true});
  assert.equal((await conflict.call('createPaper',{...body,classificationHandoff:token()})).body.code,'DOI_METADATA_CONFLICT');
  assert.equal(conflict.writes.length,0);
  const other=fixture(); await other.call('createPaper',{...body,doi:'',classificationHandoff:token()},OTHER);
  assert.equal(other.writes[0].academicClassification,undefined);
});
