const { request } = require('playwright');
const crypto = require('crypto');
const os = require('os');
const fs = require('fs');
const path = require('path');

const API = process.env.DESKTOP_API || 'http://127.0.0.1:18085';
const DATA = process.env.DESKTOP_DATA || path.join(process.env.APPDATA || os.homedir(), 'ontocode-desktop', 'data', 'ontologies', 'projects');
const FIXTURE = path.resolve(__dirname, '..', 'fixtures', 'demo-undo.owl');
const PASSWORD = crypto.createHash('sha256').update(`ontocode-e2e:${os.hostname()}:${os.userInfo().username}`).digest('hex').slice(0, 32);
const NS = 'http://pw.example/qs#';
const OWL_THING = 'http://www.w3.org/2002/07/owl#Thing';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`);
}

function savedText(projectId) {
  const dir = path.join(DATA, projectId);
  for (const file of ['ontology.current.ttl', 'ontology.current.owl']) {
    const full = path.join(dir, file);
    if (fs.existsSync(full)) return fs.readFileSync(full, 'utf8');
  }
  return '';
}

async function main() {
  const ctx = await request.newContext();
  const login = await ctx.post(`${API}/api/auth/login`, { data: { username: 'admin@ontocode.local', password: PASSWORD } });
  const body = await login.json();
  const headers = { Authorization: `Bearer ${body.token || body.jwt || (body.data && body.data.token)}` };
  const projectId = `pw-quicksave-${Date.now()}`;
  const upload = await ctx.post(`${API}/api/ontology/upload/${projectId}?action=replace&importMode=FULL&partition=NONE`, {
    headers,
    multipart: { file: { name: `qs-${Date.now()}.owl`, mimeType: 'application/rdf+xml', buffer: fs.readFileSync(FIXTURE) } },
  });
  if (!upload.ok()) throw new Error(`upload failed ${upload.status()}`);
  const annotations = `${API}/api/ontology/metadata/${projectId}/annotations`;
  for (let i = 0; i < 60; i++) {
    const r = await ctx.get(annotations, { headers });
    if (r.ok() && !(await r.text()).includes('warming')) break;
    await sleep(3000);
  }

  const mutate = async (ops) => {
    const r = await ctx.post(`${API}/api/ontology/mutations/${projectId}?draft=false`, {
      headers, data: { ops, userId: 'qs-user', username: 'qs-user', sessionId: `s-${Date.now()}` },
    });
    return r.status();
  };
  const save = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return (await ctx.post(`${API}/api/desktop/save/${projectId}`, { headers })).status();
      } catch (e) {
        if (attempt >= 2 || !/ECONNRESET|socket hang up/.test(String(e.message))) throw e;
        await sleep(500);
      }
    }
  };

  const cases = [
    ['create a class', [{ type: 'createClass', iri: `${NS}QsClass1`, label: 'Qs Class One', parent: OWL_THING }], ['QsClass1']],
    ['create an object property', [{ type: 'createObjectProperty', iri: `${NS}qsObjProp`, label: 'qs obj prop', parent: '' }], ['qsObjProp']],
    ['create a data property', [{ type: 'createDataProperty', iri: `${NS}qsDataProp`, label: 'qs data prop', parent: '' }], ['qsDataProp']],
    ['create an individual', [{ type: 'createIndividual', iri: `${NS}QsInd1`, label: 'Qs Ind One', classIri: `${NS}QsClass1` }], ['QsInd1']],
    ['rename a class label', [{ type: 'updateClassLabel', iri: `${NS}QsClass1`, label: 'Renamed Qs Label 91' }], ['Renamed Qs Label 91']],
    ['add a data value to an individual', [{ type: 'addDataPropertyAssertion', iri: `${NS}QsInd1`, property: `${NS}qsDataProp`, value: 'QS-VALUE-77' }], ['QS-VALUE-77']],
    ['link two individuals', [
      { type: 'createIndividual', iri: `${NS}QsInd2`, label: 'Qs Ind Two', classIri: `${NS}QsClass1` },
      { type: 'addObjectPropertyAssertion', iri: `${NS}QsInd1`, property: `${NS}qsObjProp`, target: `${NS}QsInd2` },
    ], ['QsInd2']],
    ['add a subclass axiom', [
      { type: 'createClass', iri: `${NS}QsChild`, label: 'Qs Child', parent: OWL_THING },
      { type: 'addSubClassOf', iri: `${NS}QsChild`, target: `${NS}QsClass1` },
    ], ['QsChild']],
  ];

  for (const [name, ops, expected] of cases) {
    const m = await mutate(ops);
    const s = await save();
    const text = savedText(projectId);
    const missing = expected.filter((token) => !text.includes(token));
    record(`edit then save at once: ${name}`, m === 200 && s === 200 && missing.length === 0,
      `mutation ${m}, save ${s}${missing.length ? ', missing in saved file: ' + missing.join(', ') : ''}`);
  }

  const comment = await ctx.post(annotations, { headers, data: { propertyIri: 'http://www.w3.org/2000/01/rdf-schema#comment', value: 'QS-COMMENT-55' } });
  const commentSave = await save();
  record('edit then save at once: ontology comment', comment.ok() && commentSave === 200 && savedText(projectId).includes('QS-COMMENT-55'),
    `add ${comment.status()}, save ${commentSave}`);

  const rapid = [`${NS}Rapid1`, `${NS}Rapid2`, `${NS}Rapid3`];
  const rapidStatus = [];
  for (const iri of rapid) rapidStatus.push(await mutate([{ type: 'createClass', iri, label: iri.split('#')[1], parent: OWL_THING }]));
  const rapidSave = await save();
  const rapidText = savedText(projectId);
  record('three quick edits then one save keeps all three',
    rapidStatus.every((s) => s === 200) && rapidSave === 200 && ['Rapid1', 'Rapid2', 'Rapid3'].every((t) => rapidText.includes(t)),
    `statuses ${rapidStatus.join(',')}, save ${rapidSave}`);

  await mutate([{ type: 'createClass', iri: `${NS}QsDoomed`, label: 'Qs Doomed', parent: OWL_THING }]);
  await save();
  const existedBefore = savedText(projectId).includes('QsDoomed');
  const del = await mutate([{ type: 'deleteClass', iri: `${NS}QsDoomed`, label: 'Qs Doomed' }]);
  const delSave = await save();
  record('delete a class then save at once removes it from the saved file',
    existedBefore && del === 200 && delSave === 200 && !savedText(projectId).includes('QsDoomed'),
    `existed before ${existedBefore}, delete ${del}, save ${delSave}`);

  await mutate([{ type: 'createClass', iri: `${NS}BeforeSync`, label: 'Before Sync', parent: OWL_THING }]);
  await sleep(21000);
  await mutate([{ type: 'createClass', iri: `${NS}DuringSync`, label: 'During Sync', parent: OWL_THING }]);
  const syncSave = await save();
  const syncText = savedText(projectId);
  record('an edit made as the background sync starts is kept by a save at once',
    syncSave === 200 && syncText.includes('BeforeSync') && syncText.includes('DuringSync'), `save ${syncSave}`);

  await sleep(5000);
  const again = await save();
  const finalText = savedText(projectId);
  const survivors = ['QsClass1', 'qsObjProp', 'qsDataProp', 'QsInd1', 'QsInd2', 'QsChild', 'Rapid3', 'BeforeSync', 'DuringSync', 'QS-COMMENT-55'];
  const lost = survivors.filter((token) => !finalText.includes(token));
  record('a second save later still has every earlier edit', again === 200 && lost.length === 0, lost.length ? 'lost: ' + lost.join(', ') : '');

  const undoCall = async (kind) => {
    const r = await ctx.post(`${API}/api/ontology/${projectId}/${kind}?draft=false`, { headers, data: { userId: 'qs-user', username: 'qs-user' } });
    return r.status();
  };
  await mutate([{ type: 'createClass', iri: `${NS}UndoMe`, label: 'Undo Me', parent: OWL_THING }]);
  await save();
  const undoInSaved = savedText(projectId).includes('UndoMe');
  const undone = await undoCall('undo');
  const undoSave = await save();
  record('undo right after a saved edit removes it from the saved file',
    undoInSaved && undone === 200 && undoSave === 200 && !savedText(projectId).includes('UndoMe'),
    `in saved file before ${undoInSaved}, undo ${undone}, save ${undoSave}`);
  const redone = await undoCall('redo');
  const redoSave = await save();
  record('redo then save at once puts it back in the saved file',
    redone === 200 && redoSave === 200 && savedText(projectId).includes('UndoMe'), `redo ${redone}, save ${redoSave}`);

  await mutate([{ type: 'createClass', iri: `${NS}KeepA`, label: 'Keep A', parent: OWL_THING }]);
  await mutate([{ type: 'createClass', iri: `${NS}DropB`, label: 'Drop B', parent: OWL_THING }]);
  const undoB = await undoCall('undo');
  const undoBSave = await save();
  const afterUndoB = savedText(projectId);
  record('undo before any save drops only the latest edit',
    undoB === 200 && undoBSave === 200 && afterUndoB.includes('KeepA') && !afterUndoB.includes('DropB'), `undo ${undoB}, save ${undoBSave}`);

  await ctx.dispose();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.log('ERROR', e.message); process.exit(2); });
