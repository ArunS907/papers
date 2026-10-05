// Offline fixtures only. No dotenv, live provider or database connection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { backfillClassification, matchPaper, PROJECTION } = require('../server/services/academic/classificationBackfill');
const { normalizeClassification, validClassification } = require('../server/services/academic/academicClassification');
const { parseArgs } = require('../scripts/backfillAcademicClassification');
const clone = value => structuredClone(value);
const work = { id: 'https://openalex.org/W123', title: 'Cellular senescence and molecular mechanisms of aging',
  authorships: [{ author: { display_name: 'Ada Researcher' } }], publication_year: 2024,
  doi: 'https://doi.org/10.1234/aging', primary_topic: { id: 'T123', display_name: 'Cellular senescence',
    domain: {id:'domains/1',display_name:'Life Sciences'}, field:{id:'fields/13',display_name:'Biochemistry, Genetics and Molecular Biology'},
    subfield:{id:'subfields/1312',display_name:'Molecular Biology'} }, topics: [] };
const paper = (id = 'one', extra = {}) => ({_id:id,title:work.title,authors:['Ada Researcher'],publicationDate:'2024',doi:'10.1234/aging',source:'manual',...extra});
function fixture(records, { apply = false, lookup = async () => clone(work), search = async () => [], beforeWrite } = {}) {
  const rows = new Map(records.map(p => [String(p._id), clone(p)])), writes = [], calls = [], waits = [];
  const run = () => backfillClassification({ papers: records, apply,
    lookup: async args => { calls.push(['lookup',args]); return lookup(args); },
    search: async (...args) => { calls.push(['search',...args]); return search(...args); },
    wait: async ms => { waits.push(ms); },
    async updateOne(filter, update, options) {
      writes.push({filter,update,options});
      const row = rows.get(String(filter._id));
      if (beforeWrite) beforeWrite(row);
      if (Object.hasOwn(row,'academicClassification')) return {modifiedCount:0};
      for (const [key, condition] of Object.entries(filter)) {
        if (key === '_id' || key === 'academicClassification') continue;
        if (condition.$exists === false ? Object.hasOwn(row,key) : JSON.stringify(row[key]) !== JSON.stringify(condition.$eq)) return {modifiedCount:0};
      }
      assert.deepEqual(Object.keys(update), ['$set']);
      assert.deepEqual(Object.keys(update.$set), ['academicClassification']);
      assert.deepEqual(options, {runValidators:true,upsert:false});
      assert.equal(validClassification(update.$set.academicClassification),true);
      row.academicClassification = clone(update.$set.academicClassification);
      return {modifiedCount:1};
    } });
  return {run,rows,writes,calls,waits};
}

test('dry-run scans fixture inventory, matches legacy papers, and performs zero writes', async () => {
  const f=fixture([paper('doi'),paper('title',{doi:''}),paper('unresolved',{doi:'',title:'Unresolved'}),paper('classified',{academicClassification:normalizeClassification(work)})],
    {search:async title=>title===work.title?[clone(work)]:[]});
  const before=clone([...f.rows]); const report=await f.run();
  assert.equal(report.scanned,4); assert.equal(report.legacyMissing,3); assert.equal(report.alreadyClassified,1);
  assert.equal(report.matched,2); assert.equal(report.skipped,1); assert.equal(report.wouldUpdate,2); assert.equal(report.updated,0);
  assert.equal(f.writes.length,0); assert.deepEqual([...f.rows],before);
});

test('--apply enriches a legacy Paper once and only writes normalized valid classification', async () => {
  const original=paper(); const f=fixture([original,clone(original)],{apply:true});
  const personal=Object.freeze({category:'Longevity',readingStatus:'to-read',tags:['personal'],notes:'Private',userId:'owner',paperId:'one'});
  const before=clone(personal); const report=await f.run();
  assert.equal(report.scanned,1); assert.equal(report.updated,1); assert.equal(f.writes.length,1);
  assert.deepEqual(f.rows.get('one'), {...original,academicClassification:normalizeClassification(work)});
  assert.deepEqual(personal,before);
  assert.ok(!/category|notes|tags|readingStatus|userId/.test(PROJECTION));
});

test('any existing classification is preserved; classified records make no provider call', async () => {
  const records=[paper('valid',{academicClassification:normalizeClassification(work)}),paper('null',{academicClassification:null}),paper('invalid',{academicClassification:{bad:true}})];
  const f=fixture(records,{apply:true}); const report=await f.run();
  assert.equal(report.alreadyClassified,1); assert.equal(report.existingInvalid,2);
  assert.equal(f.calls.length,0); assert.equal(f.writes.length,0); assert.deepEqual([...f.rows.values()],records);
});

test('DOI normalizes and is preferred to title search; it is not rewritten in Paper', async () => {
  const f=fixture([paper('doi',{doi:'https://doi.org/10.1234/AGING'})],{apply:true});
  await f.run(); assert.deepEqual(f.calls,[['lookup',{doi:'10.1234/aging'}]]);
  assert.equal(f.rows.get('doi').doi,'https://doi.org/10.1234/AGING');
});

test('stored OpenAlex ID is tried first only with source provenance and matching returned identity', async () => {
  const f=fixture([paper('trusted',{source:'openalex',externalId:'W123'})]);
  assert.equal((await f.run()).matched,1); assert.deepEqual(f.calls,[['lookup',{workId:'https://openalex.org/W123'}]]);
  const other=fixture([paper('untrusted',{externalId:'W123'})]); await other.run();
  assert.deepEqual(other.calls,[['lookup',{doi:'10.1234/aging'}]]);
});

test('missing stored work falls through to DOI; metadata disagreement does not fall through', async () => {
  const f=fixture([paper('fallback',{source:'openalex',externalId:'W123'})],{lookup:async args=>args.workId?null:clone(work)});
  assert.equal((await f.run()).matched,1); assert.equal(f.calls.length,2); assert.deepEqual(f.waits,[1100]);
  const wrong=fixture([paper('wrong',{source:'openalex',externalId:'W123'})],{lookup:async()=>({...clone(work),id:'https://openalex.org/W999'})});
  assert.equal((await wrong.run()).matched,0); assert.equal(wrong.calls.length,1);
});

for (const override of [{doi:'https://doi.org/10.1234/other'}, {title:'Completely unrelated medieval pottery study'},
  {authorships:[{author:{display_name:'Someone Else'}}]}, {publication_year:2023}, {primary_topic:null}]) {
  test('identifier lookup rejects conflicting/incomplete evidence without writing', async () => {
    const f=fixture([paper()],{apply:true,lookup:async()=>({...clone(work),...override})});
    assert.equal((await f.run()).matched,0); assert.equal(f.writes.length,0); assert.equal(f.calls.length,1);
  });
}

test('fallback requires exact informative title, full author list and same year, with one candidate only', async () => {
  const p=paper('title',{doi:''});
  assert.ok(await matchPaper(p,async()=>null,async()=>[clone(work)]));
  for (const results of [[{...clone(work),title:'Aging'}], [clone(work),{...clone(work),id:'https://openalex.org/W456'}],
    [{...clone(work),authorships:[{author:{display_name:'A. Researcher'}}]}], Array(10).fill(work)]) {
    assert.equal(await matchPaper(p,async()=>null,async()=>results),null);
  }
  assert.equal(await matchPaper({...p,publicationDate:''},async()=>null,async()=>[work]),null);
});

test('invalid DOI skips without external traffic; a DOI missing at OpenAlex cannot match another DOI', async () => {
  const f=fixture([paper('invalid',{doi:'javascript:bad'})]); await f.run(); assert.equal(f.calls.length,0);
  assert.equal(await matchPaper(paper(),async()=>null,async()=>[{...work,doi:'https://doi.org/10.1234/other'}]),null);
});

test('provider failure (including 429) halts further requests and leaves all pending Papers unchanged', async () => {
  const records=[paper('one'),paper('two')];
  const f=fixture(records,{apply:true,lookup:async()=>{throw new Error('PRIVATE PROVIDER 429');}});
  const report=await f.run(); assert.equal(report.providerFailures,1); assert.equal(report.halted,true);
  assert.equal(report.scanned,2); assert.equal(report.skipped,2); assert.equal(f.calls.length,1); assert.equal(f.writes.length,0);
  assert.deepEqual([...f.rows.values()],records); assert.ok(!JSON.stringify(report).includes('PRIVATE'));
});

test('concurrent classification or identity change prevents the conditional update', async () => {
  for (const change of [row=>{row.academicClassification=normalizeClassification(work);}, row=>{row.title='Corrected metadata';}]) {
    const f=fixture([paper()],{apply:true,beforeWrite:change}); const report=await f.run();
    assert.equal(report.updated,0); assert.equal(report.concurrentSkipped,1);
    assert.deepEqual(f.writes[0].filter.academicClassification,{$exists:false});
  }
});

test('provider requests are sequential and paced without real sleeps in tests', async () => {
  let pending=0, peak=0;
  const f=fixture([paper('one'),paper('two'),paper('three')],{lookup:async()=>{pending++;peak=Math.max(peak,pending);await Promise.resolve();pending--;return clone(work);}});
  assert.equal((await f.run()).matched,3); assert.equal(peak,1); assert.deepEqual(f.waits,[1100,1100]);
});

test('CLI defaults to dry-run, accepts only explicit apply and has no import-time I/O', () => {
  assert.deepEqual(parseArgs([]),{apply:false}); assert.deepEqual(parseArgs(['--dry-run']),{apply:false});
  assert.deepEqual(parseArgs(['--apply']),{apply:true}); assert.deepEqual(parseArgs(['--help']),{help:true});
  for(const args of [['--apply=false'],['--apply','--dry-run'],['--force']]) assert.throws(()=>parseArgs(args));
  const source=fs.readFileSync(path.join(__dirname,'../scripts/backfillAcademicClassification.js'),'utf8');
  assert.match(source,/autoCreate: false, autoIndex: false/); assert.match(source,/\.lean\(\)\.cursor/);
  assert.ok(!source.includes('UserPaper')); assert.ok(!source.includes('syncIndexes'));
});

function lookupFixture({status=200,body=work,fail=false}={}) {
  const calls=[]; const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../server/services/academic/openAlexService.js'),'utf8'),{
    module,require(name){if(name==='./boundedJson')return{async fetchBoundedJson(url,options){calls.push({url,options});if(fail)throw new Error('PRIVATE');options.checkStatus({ok:status===200,status});return body;}};
      if(name==='./academicClassification')return require('../server/services/academic/academicClassification');
      if(name==='./doi')return require('../server/services/academic/doi'); throw new Error('Unexpected dependency');}
  });return{calls,lookup:module.exports.lookupOpenAlexWork,search:module.exports.searchOpenAlexForBackfill};
}
test('maintenance title search requires a complete small result set, including the raw provider count', async () => {
  const good=lookupFixture({body:{meta:{count:1},results:[work]}});
  assert.equal((await good.search(work.title)).length,1);
  for(const body of [{results:[work]},{meta:{count:100},results:[work]},
    {meta:{count:2},results:[work,null]},{meta:{count:10},results:Array(10).fill(work)}]) {
    assert.equal((await lookupFixture({body}).search(work.title)).length,0);
  }
});

test('write failure halts further enrichment without retrying an ambiguous operation', async () => {
  let writes=0, requests=0;
  const report=await backfillClassification({papers:[paper('one'),paper('two')],apply:true,
    lookup:async()=>{requests++;return clone(work);}, wait:async()=>{},
    updateOne:async()=>{writes++;throw new Error('PRIVATE database diagnostic');}});
  assert.equal(report.writeFailures,1); assert.equal(report.updated,0); assert.equal(report.halted,true);
  assert.equal(writes,1); assert.equal(requests,1); assert.ok(!JSON.stringify(report).includes('PRIVATE'));
});
test('work/DOI maintenance lookups use a fixed origin and the existing bounded response contract', async () => {
  for (const args of [{workId:'W123'},{doi:'DOI:10.1234/AGING'}]) {
    const f=lookupFixture(); await f.lookup(args); const {url,options}=f.calls[0];
    assert.equal(new URL(url).origin,'https://api.openalex.org'); assert.equal(options.maxBytes,2*1024*1024); assert.equal(options.timeoutMs,8000);
    assert.equal(decodeURIComponent(new URL(url).pathname),args.workId?'/works/W123':'/works/https://doi.org/10.1234/aging');
  }
});
test('lookup distinguishes absence from failure and never returns raw provider diagnostics', async () => {
  assert.equal(await lookupFixture({status:404}).lookup({workId:'W123'}),null);
  for (const options of [{status:429},{status:500},{fail:true},{body:{}},{body:null}]) {
    await assert.rejects(lookupFixture(options).lookup({workId:'W123'}),{message:'Academic lookup is temporarily unavailable.'});
  }
  const f=lookupFixture(); await assert.rejects(f.lookup({workId:'https://evil.invalid/W1'})); assert.equal(f.calls.length,0);
});

for (const apply of [false,true]) test(`CLI ${apply?'apply':'dry-run'} wires model-only queries and disables automatic writes/index creation`, async () => {
  const calls=[], output=[], writes=[];
  const cursor={async *[Symbol.asyncIterator](){yield paper();},async close(){calls.push('close');}};
  const query={select(value){assert.equal(value,PROJECTION);return this;},sort(){return this;},cursor(options){assert.equal(options.batchSize,100);return cursor;},lean(){return this;}};
  const Paper={find(){calls.push('find');return query;},async updateOne(...args){writes.push(args);return{modifiedCount:1};}};
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../scripts/backfillAcademicClassification.js'),'utf8'),{
    module,__dirname:path.join(__dirname,'../scripts'),process:{env:{MONGODB_URI:'mongodb://synthetic.invalid/fixture'}},
    console:{log:value=>output.push(value),error:value=>output.push(value)},
    require(name){
      if(name==='node:path')return path;
      if(name==='../server/services/academic/classificationBackfill')return{PROJECTION,backfillClassification:args=>backfillClassification({...args,lookup:async()=>clone(work),wait:async()=>{}})};
      if(name==='dotenv')return{config(){calls.push('config');}};
      if(name==='mongoose')return{set(key,value){calls.push([key,value]);},async connect(uri,options){assert.equal(uri,'mongodb://synthetic.invalid/fixture');assert.equal(options.autoCreate,false);assert.equal(options.autoIndex,false);calls.push('connect');},async disconnect(){calls.push('disconnect');}};
      if(name==='../server/models/Paper')return Paper;
      throw new Error('Unexpected dependency: '+name);
    }
  });
  assert.equal(calls.length,0,'Import is side-effect free');
  assert.equal(await module.exports.main(apply?['--apply']:[]),0);
  assert.equal(writes.length,apply?1:0);
  assert.ok(calls.findIndex(value=>Array.isArray(value)&&value[0]==='autoCreate'&&value[1]===false)<calls.indexOf('connect'));
  assert.ok(calls.findIndex(value=>Array.isArray(value)&&value[0]==='autoIndex'&&value[1]===false)<calls.indexOf('connect'));
  assert.ok(calls.includes('close'));assert.ok(calls.includes('disconnect'));
  const report=JSON.parse(output[0]);assert.equal(report.updated,apply?1:0);
  assert.ok(!output.join('').includes('synthetic.invalid'));assert.ok(!output.join('').includes(work.title));
});
