const { request } = require('playwright');
const crypto = require('crypto');
const os = require('os');
const fs = require('fs');
const path = require('path');

const API = process.env.DESKTOP_API || 'http://127.0.0.1:18085';
const DATA = process.env.DESKTOP_DATA || path.join(process.env.APPDATA || os.homedir(), 'ontocode-desktop', 'data', 'ontologies', 'projects');
const FIXTURE = path.resolve(__dirname, '..', 'fixtures', 'demo-undo.owl');
const PASSWORD = crypto.createHash('sha256').update(`ontocode-e2e:${os.hostname()}:${os.userInfo().username}`).digest('hex').slice(0, 32);
const NS = 'http://pw.example/an#';
const RDFS_COMMENT = 'http://www.w3.org/2000/01/rdf-schema#comment';
const SKOS_DEFINITION = 'http://www.w3.org/2004/02/skos/core#definition';
const DC_DESCRIPTION = 'http://purl.org/dc/terms/description';
const OWL_DEPRECATED = 'http://www.w3.org/2002/07/owl#deprecated';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const CUSTOM = `${NS}customNote`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`);
}
const count = (text, token) => text.split(token).length - 1;

async function main() {
  const ctx = await request.newContext();
  const login = await ctx.post(`${API}/api/auth/login`, { data: { username: 'admin@ontocode.local', password: PASSWORD } });
  const body = await login.json();
  const headers = { Authorization: `Bearer ${body.token || body.jwt || (body.data && body.data.token)}` };
  const projectId = `pw-annot-${Date.now()}`;
  const up = await ctx.post(`${API}/api/ontology/upload/${projectId}?action=replace&importMode=FULL&partition=NONE`, {
    headers, multipart: { file: { name: `an-${Date.now()}.owl`, mimeType: 'application/rdf+xml', buffer: fs.readFileSync(FIXTURE) } },
  });
  if (!up.ok()) throw new Error(`upload failed ${up.status()}`);
  for (let i = 0; i < 60; i++) {
    const r = await ctx.get(`${API}/api/ontology/metadata/${projectId}/annotations`, { headers });
    if (r.ok() && !(await r.text()).includes('warming')) break;
    await sleep(3000);
  }

  const mutate = async (ops) => {
    const r = await ctx.post(`${API}/api/ontology/mutations/${projectId}?draft=false`, {
      headers, data: { ops, userId: 'an-user', username: 'an-user', sessionId: `s-${Date.now()}` },
    });
    return { status: r.status(), text: await r.text().catch(() => '') };
  };
  const save = async () => {
    for (let a = 0; ; a++) {
      try { return (await ctx.post(`${API}/api/desktop/save/${projectId}`, { headers })).status(); }
      catch (e) { if (a >= 2 || !/ECONNRESET|socket hang up/.test(String(e.message))) throw e; await sleep(500); }
    }
  };
  const saved = () => {
    const dir = path.join(DATA, projectId);
    for (const f of ['ontology.current.ttl', 'ontology.current.owl']) {
      const full = path.join(dir, f);
      if (fs.existsSync(full)) return fs.readFileSync(full, 'utf8');
    }
    return '';
  };
  const usage = async (kind, param, iri) => {
    const r = await ctx.get(`${API}/api/ontology/${kind}/usage/${projectId}?${param}=${encodeURIComponent(iri)}`, { headers });
    return { status: r.status(), text: await r.text() };
  };

  const kinds = [
    ['class', 'createClass', `${NS}AnClass`, { parent: 'http://www.w3.org/2002/07/owl#Thing' }],
    ['object property', 'createObjectProperty', `${NS}anObjProp`, { parent: '' }],
    ['data property', 'createDataProperty', `${NS}anDataProp`, { parent: '' }],
    ['annotation property', 'createAnnotationProperty', `${NS}anAnnProp`, { parent: '' }],
    ['individual', 'createIndividual', `${NS}AnInd`, { classIri: `${NS}AnClass` }],
    ['datatype', 'createDatatype', `${NS}AnDatatype`, {}],
  ];
  for (const [label, type, iri, extra] of kinds) {
    const m = await mutate([{ type, iri, label: `An ${label}`, ...extra }]);
    record(`create ${label}`, m.status === 200, `status ${m.status}`);
  }
  await save();

  for (const [label, , iri] of kinds) {
    const tag = label.replace(/\W/g, '');
    const note = async (op, extra) => mutate([{ type: op, iri, property: RDFS_COMMENT, ...extra }]);

    let r = await note('addAnnotation', { value: `Plain-${tag}` });
    await save();
    let t = saved();
    record(`${label}: add a plain comment`, r.status === 200 && count(t, `Plain-${tag}`) === 1, `status ${r.status}, copies ${count(t, `Plain-${tag}`)}`);

    r = await note('addAnnotation', { value: `French-${tag}`, language: 'fr' });
    await save();
    t = saved();
    const langOk = new RegExp(`French-${tag}"@fr|xml:lang="fr"[^>]*>\\s*French-${tag}`).test(t);
    record(`${label}: add a comment with a language`, r.status === 200 && langOk, `status ${r.status}, language kept ${langOk}`);

    r = await mutate([{ type: 'addAnnotation', iri, property: CUSTOM, value: '42', datatype: `${XSD}integer` }]);
    await save();
    t = saved();
    const typedOk = /"42"\^\^(xsd:integer|<http:\/\/www\.w3\.org\/2001\/XMLSchema#integer>)|XMLSchema#integer"[^>]*>\s*42</.test(t);
    record(`${label}: add a typed value (integer)`, r.status === 200 && typedOk, `status ${r.status}, datatype kept ${typedOk}`);

    const special = `Special-${tag} say "hi" café 中文 <b> & done`;
    r = await mutate([{ type: 'addAnnotation', iri, property: SKOS_DEFINITION, value: special }]);
    await save();
    t = saved();
    record(`${label}: add a definition with quotes, accents, symbols`, r.status === 200 && t.includes(`Special-${tag}`) && t.includes('café') && t.includes('中文'), `status ${r.status}`);

    r = await mutate([{ type: 'addAnnotation', iri, property: DC_DESCRIPTION, value: `Line1\nLine2-${tag}` }]);
    await save();
    t = saved();
    record(`${label}: add a description with a line break`, r.status === 200 && t.includes(`Line2-${tag}`), `status ${r.status}`);

    r = await mutate([{ type: 'addAnnotation', iri, property: OWL_DEPRECATED, value: 'true', datatype: `${XSD}boolean` }]);
    await save();
    t = saved();
    record(`${label}: mark as deprecated`, r.status === 200 && /deprecated/.test(t), `status ${r.status}`);

    r = await note('addAnnotation', { value: `Plain-${tag}` });
    await save();
    t = saved();
    record(`${label}: adding the same comment again does not duplicate it`, count(t, `Plain-${tag}`) === 1, `status ${r.status}, copies ${count(t, `Plain-${tag}`)}`);

    r = await note('updateAnnotation', { value: `Changed-${tag}`, oldValue: `Plain-${tag}` });
    await save();
    t = saved();
    record(`${label}: update a comment`, r.status === 200 && t.includes(`Changed-${tag}`) && !t.includes(`Plain-${tag}`), `status ${r.status}`);

    r = await note('updateAnnotation', { value: `Nope-${tag}`, oldValue: `DoesNotExist-${tag}` });
    await save();
    t = saved();
    record(`${label}: updating a comment that is not there changes nothing else`, t.includes(`Changed-${tag}`) && t.includes(`French-${tag}`), `status ${r.status}, new value present ${t.includes(`Nope-${tag}`)}`);

    r = await note('deleteAnnotation', { value: `French-${tag}`, language: 'fr' });
    await save();
    t = saved();
    record(`${label}: delete a comment with a language`, r.status === 200 && !t.includes(`French-${tag}`) && t.includes(`Changed-${tag}`), `status ${r.status}`);

    r = await note('deleteAnnotation', { value: `NeverExisted-${tag}` });
    await save();
    t = saved();
    record(`${label}: deleting a comment that is not there changes nothing else`, t.includes(`Changed-${tag}`), `status ${r.status}`);

    r = await note('deleteAnnotation', { value: `Changed-${tag}` });
    await save();
    record(`${label}: delete the plain comment`, r.status === 200 && !saved().includes(`Changed-${tag}`), `status ${r.status}`);
  }

  await mutate([
    { type: 'createIndividual', iri: `${NS}AnInd2`, label: 'An ind 2', classIri: `${NS}AnClass` },
    { type: 'addObjectPropertyAssertion', iri: `${NS}AnInd`, property: `${NS}anObjProp`, target: `${NS}AnInd2` },
    { type: 'addDataPropertyAssertion', iri: `${NS}AnInd`, property: `${NS}anDataProp`, value: 'hello' },
  ]);
  await sleep(1500);
  const checks = [
    ['class usage lists the individuals of the class', 'classes', 'classIri', `${NS}AnClass`, 'AnInd'],
    ['object property usage lists the individual that uses it', 'properties', 'propertyIri', `${NS}anObjProp`, `${NS}AnInd"`],
    ['data property usage lists the individual that uses it', 'properties', 'propertyIri', `${NS}anDataProp`, `${NS}AnInd"`],
    ['individual usage answers', 'individuals', 'individualIri', `${NS}AnInd2`, null],
    ['datatype usage answers', 'datatypes', 'datatypeIri', `${NS}AnDatatype`, null],
  ];
  for (const [name, kind, param, iri, expect] of checks) {
    const u = await usage(kind, param, iri);
    record(name, u.status === 200 && (expect === null || u.text.includes(expect)), `status ${u.status}, ${u.text.length} bytes`);
  }

  await mutate([{ type: 'addAnnotation', iri: `${NS}AnClass`, property: CUSTOM, value: 'UsageProbe' }]);
  await sleep(1500);
  const apUse = await ctx.get(`${API}/api/ontology/annotation-properties/${projectId}/usage?propertyIri=${encodeURIComponent(CUSTOM)}`, { headers });
  const apText = await apUse.text();
  record('annotation property usage lists the class that uses it', apUse.status() === 200 && apText.includes('AnClass'), `status ${apUse.status()}`);
  await mutate([{ type: 'deleteAnnotation', iri: `${NS}AnClass`, property: CUSTOM, value: 'UsageProbe' }]);
  await sleep(1500);
  const apAfter = await ctx.get(`${API}/api/ontology/annotation-properties/${projectId}/usage?propertyIri=${encodeURIComponent(CUSTOM)}`, { headers });
  const apAfterText = await apAfter.text();
  record('after deleting the annotation, its property no longer lists the class (no stale usage)',
    apAfter.status() === 200 && !apAfterText.includes('UsageProbe'), `status ${apAfter.status()}`);

  await mutate([{ type: 'deleteIndividual', iri: `${NS}AnInd2` }]);
  await sleep(1500);
  const classAfter = await usage('classes', 'classIri', `${NS}AnClass`);
  record('after deleting an individual, the class usage no longer lists it (no stale usage)',
    classAfter.status === 200 && !classAfter.text.includes('AnInd2'), `status ${classAfter.status}`);

  await ctx.dispose();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.log('ERROR', e.message); process.exit(2); });
