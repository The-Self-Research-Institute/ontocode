const { request } = require('playwright');
const crypto = require('crypto');
const os = require('os');
const fs = require('fs');
const path = require('path');

const API = process.env.DESKTOP_API || 'http://127.0.0.1:18085';
const DATA = process.env.DESKTOP_DATA || path.join(process.env.APPDATA || os.homedir(), 'ontocode-desktop', 'data', 'ontologies', 'projects');
const FIXTURE = path.resolve(__dirname, '..', 'fixtures', 'demo-undo.owl');
const PASSWORD = crypto.createHash('sha256').update(`ontocode-e2e:${os.hostname()}:${os.userInfo().username}`).digest('hex').slice(0, 32);
const NS = 'http://pw.example/ds#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const THING = `${OWL}Thing`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const count = (text, token) => text.split(token).length - 1;

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`);
}

async function main() {
  const ctx = await request.newContext();
  const login = await ctx.post(`${API}/api/auth/login`, { data: { username: 'admin@ontocode.local', password: PASSWORD } });
  const body = await login.json();
  const headers = { Authorization: `Bearer ${body.token || body.jwt || (body.data && body.data.token)}` };
  const projectId = `pw-desc-${Date.now()}`;
  const up = await ctx.post(`${API}/api/ontology/upload/${projectId}?action=replace&importMode=FULL&partition=NONE`, {
    headers, multipart: { file: { name: `ds-${Date.now()}.owl`, mimeType: 'application/rdf+xml', buffer: fs.readFileSync(FIXTURE) } },
  });
  if (!up.ok()) throw new Error(`upload failed ${up.status()}`);
  for (let i = 0; i < 60; i++) {
    const r = await ctx.get(`${API}/api/ontology/metadata/${projectId}/annotations`, { headers });
    if (r.ok() && !(await r.text()).includes('warming')) break;
    await sleep(3000);
  }

  const retry = async (fn) => {
    for (let a = 0; ; a++) {
      try { return await fn(); } catch (e) {
        if (a >= 2 || !/ECONNRESET|socket hang up/.test(String(e.message))) throw e;
        await sleep(500);
      }
    }
  };
  const mutate = (ops) => retry(async () => {
    const r = await ctx.post(`${API}/api/ontology/mutations/${projectId}?draft=false`, {
      headers, data: { ops, userId: 'ds-user', username: 'ds-user', sessionId: `s-${Date.now()}-${crypto.randomUUID()}` },
    });
    return { status: r.status(), text: await r.text().catch(() => '') };
  });
  const save = () => retry(async () => (await ctx.post(`${API}/api/desktop/save/${projectId}`, { headers })).status());
  const saved = () => {
    const dir = path.join(DATA, projectId);
    for (const f of ['ontology.current.ttl', 'ontology.current.owl']) {
      const full = path.join(dir, f);
      if (fs.existsSync(full)) return fs.readFileSync(full, 'utf8');
    }
    return '';
  };
  const detailsUrl = (kind, iri) => {
    const q = encodeURIComponent(iri);
    if (kind === 'class') return `${API}/api/ontology/classes/details/${projectId}?classIri=${q}`;
    if (kind === 'individual') return `${API}/api/ontology/individual-details/${projectId}?individualIri=${q}`;
    return `${API}/api/ontology/properties/detail/${projectId}?iri=${q}`;
  };
  const details = (kind, iri) => retry(async () => {
    const r = await ctx.get(detailsUrl(kind, iri), { headers });
    return r.ok() ? await r.text() : `HTTP ${r.status()}`;
  });

  let n = 0;
  const create = {
    class: (iri) => ({ type: 'createClass', iri, label: iri.split('#')[1], parent: THING }),
    objectProperty: (iri) => ({ type: 'createObjectProperty', iri, label: iri.split('#')[1], parent: '' }),
    dataProperty: (iri) => ({ type: 'createDataProperty', iri, label: iri.split('#')[1], parent: '' }),
    individual: (iri, classIri) => ({ type: 'createIndividual', iri, label: iri.split('#')[1], classIri }),
  };

  // One case = create the entities, add a statement, check it in the details and the saved file,
  // add it a second time, save and reload, then delete it and check it is gone.
  async function runCase(label, kind, build) {
    const id = ++n;
    const ctxIds = { s: `${NS}S${id}`, t: `${NS}T${id}`, u: `${NS}U${id}`, p: `${NS}p${id}`, dp: `${NS}dp${id}`, ind: `${NS}ind${id}`, c: `${NS}C${id}` };
    const spec = build(ctxIds);
    const setup = await mutate(spec.setup);
    if (setup.status !== 200) return record(`${label}: setup`, false, `${setup.status} ${setup.text.slice(0, 100)}`);
    await save();
    const dtoken = spec.dtoken || spec.token;
    const base = count(saved(), spec.token);
    const add = await mutate(spec.add);
    record(`${label}: add accepted`, add.status === 200, add.status === 200 ? '' : `${add.status} ${add.text.slice(0, 120)}`);
    if (add.status !== 200) return;
    const d1 = await details(kind, ctxIds.s);
    const present = dtoken && d1.includes(dtoken);
    record(`${label}: shown in details`, !!present, present ? '' : d1.slice(0, 160));
    const dup = await mutate(spec.add);
    const d1b = await details(kind, ctxIds.s);
    record(`${label}: adding it twice keeps one copy`, dup.status < 500 && count(d1b, dtoken) === count(d1, dtoken), `status ${dup.status}, ${count(d1, dtoken)} -> ${count(d1b, dtoken)}`);
    await save();
    const withAdd = count(saved(), spec.token);
    record(`${label}: written to the saved file`, withAdd > base, `${base} -> ${withAdd}`);
    const d2 = await details(kind, ctxIds.s);
    record(`${label}: still shown after save and reload`, d2.includes(dtoken));
    if (!spec.del) return;
    const del = await mutate(typeof spec.del === 'function' ? spec.del(d2) : spec.del);
    record(`${label}: delete accepted`, del.status === 200, del.status === 200 ? '' : `${del.status} ${del.text.slice(0, 120)}`);
    const d3 = await details(kind, ctxIds.s);
    record(`${label}: gone from details after delete`, !d3.includes(dtoken), d3.includes(dtoken) ? d3.slice(0, 160) : '');
    await save();
    const afterDel = count(saved(), spec.token);
    record(`${label}: gone from the saved file after delete`, afterDel < withAdd, `${withAdd} -> ${afterDel}`);
    const again = await mutate(typeof spec.del === 'function' ? spec.del(d2) : spec.del);
    record(`${label}: deleting it again does not fail`, again.status < 500, `status ${again.status}`);
  }

  const cls = (i) => create.class(i);
  const restriction = (label, restrictionType, cardinality, axiomType, target) => runCase(`Class ${label}`, 'class', (x) => ({
    setup: [cls(x.s), cls(x.t), create.objectProperty(x.p), create.individual(x.ind, x.t)],
    add: [{ type: 'addObjectRestriction', iri: x.s, property: x.p, restrictionType, target: target === 'ind' ? x.ind : x.t, cardinality, axiomType }],
    del: [{ type: 'deleteObjectRestriction', iri: x.s, property: x.p, restrictionType, target: target === 'ind' ? x.ind : x.t, cardinality, axiomType }],
    token: x.p,
  }));

  // ---------------- classes ----------------
  await runCase('Class subclass-of', 'class', (x) => ({
    setup: [cls(x.s), cls(x.t)], add: [{ type: 'addSubClassOf', iri: x.s, target: x.t }], del: [{ type: 'deleteSubClassOf', iri: x.s, target: x.t }], token: x.t,
  }));
  await runCase('Class equivalent-to', 'class', (x) => ({
    setup: [cls(x.s), cls(x.t)], add: [{ type: 'addEquivalentClass', iri: x.s, target: x.t }], del: [{ type: 'deleteEquivalentClass', iri: x.s, target: x.t }], token: x.t,
  }));
  await runCase('Class disjoint-with', 'class', (x) => ({
    setup: [cls(x.s), cls(x.t)], add: [{ type: 'addDisjointWith', iri: x.s, target: x.t }], del: [{ type: 'deleteDisjointWith', iri: x.s, target: x.t }], token: x.t,
  }));
  await restriction('some (subclass)', 'some', undefined, 'SubClassOf');
  await restriction('only (subclass)', 'only', undefined, 'SubClassOf');
  await restriction('min 2 (subclass)', 'min', 2, 'SubClassOf');
  await restriction('max 3 (subclass)', 'max', 3, 'SubClassOf');
  await restriction('exactly 1 (subclass)', 'exactly', 1, 'SubClassOf');
  await restriction('value (subclass)', 'value', undefined, 'SubClassOf', 'ind');
  await restriction('some (equivalent)', 'some', undefined, 'EquivalentTo');
  await runCase('Class data restriction (some integer)', 'class', (x) => ({
    setup: [cls(x.s), create.dataProperty(x.dp)],
    add: [{ type: 'addDataRestriction', iri: x.s, property: x.dp, restrictionType: 'some', target: `${XSD}integer`, axiomType: 'SubClassOf' }],
    del: [{ type: 'deleteDataRestriction', iri: x.s, property: x.dp, restrictionType: 'some', target: `${XSD}integer`, axiomType: 'SubClassOf' }],
    token: x.dp,
  }));
  await runCase('Class data restriction (min 2 string)', 'class', (x) => ({
    setup: [cls(x.s), create.dataProperty(x.dp)],
    add: [{ type: 'addDataRestriction', iri: x.s, property: x.dp, restrictionType: 'min', target: `${XSD}string`, cardinality: 2, axiomType: 'SubClassOf' }],
    del: [{ type: 'deleteDataRestriction', iri: x.s, property: x.dp, restrictionType: 'min', target: `${XSD}string`, cardinality: 2, axiomType: 'SubClassOf' }],
    token: x.dp,
  }));
  await runCase('Class intersection (equivalent)', 'class', (x) => ({
    setup: [cls(x.s), cls(x.t), cls(x.u)], add: [{ type: 'addIntersection', iri: x.s, value: `${x.t} ${x.u}`, axiomType: 'EquivalentTo' }], token: x.u,
  }));
  await runCase('Class union (equivalent)', 'class', (x) => ({
    setup: [cls(x.s), cls(x.t), cls(x.u)], add: [{ type: 'addUnion', iri: x.s, value: `${x.t} ${x.u}`, axiomType: 'EquivalentTo' }], token: x.u,
  }));
  await runCase('Class disjoint-union', 'class', (x) => ({
    setup: [cls(x.s), cls(x.t), cls(x.u)], add: [{ type: 'addDisjointUnion', iri: x.s, value: `${x.t} ${x.u}` }], token: x.u,
  }));
  await runCase('Class has-key', 'class', (x) => ({
    setup: [cls(x.s), create.dataProperty(x.dp)], add: [{ type: 'addHasKey', iri: x.s, value: x.dp }], token: x.dp,
  }));

  // ---------------- object properties ----------------
  const prop = (label, kind, build) => runCase(label, kind, build);
  await prop('Object property domain', 'objectProperty', (x) => ({
    setup: [create.objectProperty(x.s), cls(x.t)], add: [{ type: 'addPropertyDomain', iri: x.s, target: x.t }], del: [{ type: 'deletePropertyDomain', iri: x.s, target: x.t }], token: x.t,
  }));
  await prop('Object property range', 'objectProperty', (x) => ({
    setup: [create.objectProperty(x.s), cls(x.t)], add: [{ type: 'addPropertyRange', iri: x.s, target: x.t }], del: [{ type: 'deletePropertyRange', iri: x.s, target: x.t }], token: x.t,
  }));
  for (const ch of ['Functional', 'InverseFunctional', 'Transitive', 'Symmetric', 'Asymmetric', 'Reflexive', 'Irreflexive']) {
    await prop(`Object property ${ch}`, 'objectProperty', (x) => ({
      setup: [create.objectProperty(x.s)], add: [{ type: 'addCharacteristic', iri: x.s, target: `${OWL}${ch}Property` }],
      del: [{ type: 'deleteCharacteristic', iri: x.s, target: `${OWL}${ch}Property` }], token: `${ch}Property`, dtoken: `"${ch}"`,
    }));
  }
  await prop('Object property inverse-of', 'objectProperty', (x) => ({
    setup: [create.objectProperty(x.s), create.objectProperty(x.p)], add: [{ type: 'addInverseProperty', iri: x.s, target: x.p }], del: [{ type: 'deleteInverseProperty', iri: x.s, target: x.p }], token: x.p,
  }));
  await prop('Object property sub-property-of', 'objectProperty', (x) => ({
    setup: [create.objectProperty(x.s), create.objectProperty(x.p)], add: [{ type: 'addSubPropertyOf', iri: x.s, target: x.p }], del: [{ type: 'deleteSubPropertyOf', iri: x.s, target: x.p }], token: x.p,
  }));
  await prop('Object property equivalent-to', 'objectProperty', (x) => ({
    setup: [create.objectProperty(x.s), create.objectProperty(x.p)], add: [{ type: 'addEquivalentProperty', iri: x.s, target: x.p }], del: [{ type: 'deleteEquivalentProperty', iri: x.s, target: x.p }], token: x.p,
  }));
  await prop('Object property disjoint-with', 'objectProperty', (x) => ({
    setup: [create.objectProperty(x.s), create.objectProperty(x.p)], add: [{ type: 'addDisjointProperty', iri: x.s, target: x.p }], del: [{ type: 'deleteDisjointProperty', iri: x.s, target: x.p }], token: x.p,
  }));
  await prop('Object property chain', 'objectProperty', (x) => ({
    setup: [create.objectProperty(x.s), create.objectProperty(x.p), create.objectProperty(`${NS}q${n}`)],
    add: [{ type: 'addPropertyChain', iri: x.s, value: `${x.p} o ${NS}q${n}` }],
    del: [{ type: 'deletePropertyChain', iri: x.s, value: `${x.p} o ${NS}q${n}` }], token: x.p,
  }));

  // ---------------- data properties ----------------
  await prop('Data property domain', 'dataProperty', (x) => ({
    setup: [create.dataProperty(x.s), cls(x.t)], add: [{ type: 'addPropertyDomain', iri: x.s, target: x.t }], del: [{ type: 'deletePropertyDomain', iri: x.s, target: x.t }], token: x.t,
  }));
  await prop('Data property range (integer)', 'dataProperty', (x) => ({
    setup: [create.dataProperty(x.s)], add: [{ type: 'addPropertyRange', iri: x.s, target: `${XSD}integer` }], del: [{ type: 'deletePropertyRange', iri: x.s, target: `${XSD}integer` }], token: 'integer',
  }));
  await prop('Data property Functional', 'dataProperty', (x) => ({
    setup: [create.dataProperty(x.s)], add: [{ type: 'addCharacteristic', iri: x.s, target: `${OWL}FunctionalProperty` }],
    del: [{ type: 'deleteCharacteristic', iri: x.s, target: `${OWL}FunctionalProperty` }], token: 'FunctionalProperty', dtoken: '"Functional"',
  }));
  await prop('Data property sub-property-of', 'dataProperty', (x) => ({
    setup: [create.dataProperty(x.s), create.dataProperty(x.dp)], add: [{ type: 'addSubPropertyOf', iri: x.s, target: x.dp }], del: [{ type: 'deleteSubPropertyOf', iri: x.s, target: x.dp }], token: x.dp,
  }));

  // ---------------- individuals ----------------
  await runCase('Individual type', 'individual', (x) => ({
    setup: [cls(x.t), cls(x.u), create.individual(x.s, x.t)], add: [{ type: 'addClassAssertion', iri: x.s, classIri: x.u }], del: [{ type: 'removeClassAssertion', iri: x.s, classIri: x.u }], token: x.u,
  }));
  await runCase('Individual same-as', 'individual', (x) => ({
    setup: [cls(x.t), create.individual(x.s, x.t), create.individual(x.ind, x.t)], add: [{ type: 'addSameIndividual', iri: x.s, target: x.ind }], del: [{ type: 'deleteSameIndividual', iri: x.s, target: x.ind }], token: x.ind,
  }));
  await runCase('Individual different-from', 'individual', (x) => ({
    setup: [cls(x.t), create.individual(x.s, x.t), create.individual(x.ind, x.t)], add: [{ type: 'addDifferentIndividual', iri: x.s, target: x.ind }], del: [{ type: 'deleteDifferentIndividual', iri: x.s, target: x.ind }], token: x.ind,
  }));
  await runCase('Individual object property assertion', 'individual', (x) => ({
    setup: [cls(x.t), create.individual(x.s, x.t), create.individual(x.ind, x.t), create.objectProperty(x.p)],
    add: [{ type: 'addObjectPropertyAssertion', iri: x.s, property: x.p, target: x.ind }], del: [{ type: 'deleteObjectPropertyAssertion', iri: x.s, property: x.p, target: x.ind }], token: x.ind,
  }));
  await runCase('Individual data property assertion', 'individual', (x) => ({
    setup: [cls(x.t), create.individual(x.s, x.t), create.dataProperty(x.dp)],
    add: [{ type: 'addDataPropertyAssertion', iri: x.s, property: x.dp, value: 'val4242', datatype: `${XSD}string` }],
    del: [{ type: 'deleteDataPropertyAssertion', iri: x.s, property: x.dp, value: 'val4242', datatype: `${XSD}string` }], token: 'val4242',
  }));
  await runCase('Individual negative object property assertion', 'individual', (x) => ({
    setup: [cls(x.t), create.individual(x.s, x.t), create.individual(x.ind, x.t), create.objectProperty(x.p)],
    add: [{ type: 'addNegativeObjectPropertyAssertion', iri: x.s, property: x.p, target: x.ind }], del: [{ type: 'deleteNegativeObjectPropertyAssertion', iri: x.s, property: x.p, target: x.ind }], token: x.p,
  }));
  await runCase('Individual negative data property assertion', 'individual', (x) => ({
    setup: [cls(x.t), create.individual(x.s, x.t), create.dataProperty(x.dp)],
    add: [{ type: 'addNegativeDataPropertyAssertion', iri: x.s, property: x.dp, value: 'neg4242', datatype: `${XSD}string` }],
    del: [{ type: 'deleteNegativeDataPropertyAssertion', iri: x.s, property: x.dp, value: 'neg4242', datatype: `${XSD}string` }], token: 'neg4242',
  }));

  // ---------------- negative cases ----------------
  const ghost = `${NS}Ghost${Date.now()}`;
  const neg = async (name, ops) => {
    const r = await mutate(ops);
    record(`Negative: ${name} does not crash the server`, r.status < 500, `status ${r.status} ${r.status >= 400 ? r.text.slice(0, 100) : ''}`);
  };
  await neg('subclass-of on an item that does not exist', [{ type: 'addSubClassOf', iri: ghost, target: THING }]);
  await neg('domain on a property that does not exist', [{ type: 'addPropertyDomain', iri: ghost, target: THING }]);
  await neg('restriction with a missing property', [{ type: 'addObjectRestriction', iri: `${NS}S1`, property: ghost, restrictionType: 'some', target: THING, axiomType: 'SubClassOf' }]);
  await neg('cardinality without a number', [{ type: 'addObjectRestriction', iri: `${NS}S1`, property: `${NS}p5`, restrictionType: 'min', target: THING, axiomType: 'SubClassOf' }]);
  await neg('an unknown characteristic', [{ type: 'addCharacteristic', iri: `${NS}S20`, target: `${OWL}NotARealProperty` }]);
  await neg('subclass-of itself', [{ type: 'addSubClassOf', iri: `${NS}S1`, target: `${NS}S1` }]);
  await neg('an empty IRI', [{ type: 'addSubClassOf', iri: '', target: THING }]);
  await neg('class assertion on a missing individual', [{ type: 'addClassAssertion', iri: ghost, classIri: THING }]);
  await neg('delete of an item that does not exist', [{ type: 'deleteSubClassOf', iri: ghost, target: THING }]);
  await neg('an unknown operation name', [{ type: 'notARealOperation', iri: `${NS}S1` }]);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) { console.log('FAILED:'); failed.forEach((f) => console.log('  - ' + f.name)); }
  await ctx.dispose();
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error('ERROR', e); process.exit(2); });
