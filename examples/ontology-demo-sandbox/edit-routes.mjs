const reads = {
  POST: [
    /^\/api\/sparql\/query\/[^/]+$/,
    /^\/api\/ontology\/(?:warm|annotations\/batch)\/[^/]+$/,
    /^\/api\/ontology\/validate\/[^/]+$/,
    /^\/api\/ontology\/graph\/[^/]+\/(?:nodes|outline\/places)$/,
    /^\/api\/ontology\/[^/]+\/(?:validate|dl-query|explain-inference|expression\/parse)$/,
    /^\/api\/ontology\/[^/]+\/health-report(?:\/[^/]+\/stop)?$/,
    /^\/api\/ontology\/[^/]+\/health-shapes\/summary$/,
    /^\/api\/ontology\/health-report\/batch$/,
    /^\/api\/ontology\/metadata\/[^/]+\/imports\/check$/,
    /^\/api\/ontology\/[^/]+\/pull-from-public\/analyze$/,
    /^\/api\/ontology\/spreadsheet-import\/[^/]+\/(?:preview|parse)$/,
    /^\/api\/ontology\/spreadsheet-import\/[^/]+\/rules\/validate$/,
    /^\/api\/ontology\/export-async\/[^/]+$/,
    /^\/api\/ontology\/[^/]+\/draft\/copy$/,
    /^\/api\/ontology\/[^/]+\/drafts$/,
    /^\/api\/ontology\/[^/]+\/rules\/execute$/,
    /^\/api\/ontology\/[^/]+\/code-view-cache$/,
    /^\/api\/sparql\/[^/]+\/queries$/,
    /^\/api\/projects\/[^/]+\/merge\/analyze$/,
    /^\/api\/projects\/[^/]+\/files$/,
    /^\/api\/swrl\/[^/]+\/(?:validate|execute(?:\/selected)?|owl2rl|explain|sqwrl\/query)$/,
    /^\/api\/swrl\/[^/]+\/rules\/(?:parse|[^/]+\/(?:test|why-not))$/,
    /^\/api\/swrl\/[^/]+\/cache\/clear$/,
    /^\/api\/workspaces\/[^/]+\/select$/,
    /^\/api\/collab-graph\/[^/]+\/clear-cache$/,
    /^\/api\/ontology\/visualization\/clear-cache$/,
    /^\/api\/ontology\/[^/]+\/undo$/,
    /^\/api\/ontology\/[^/]+\/change-sets\/[^/]+\/undo$/,
  ],
  PUT: [
    /^\/api\/auth\/last-opened$/,
    /^\/api\/preferences\/[^/]+$/,
    /^\/api\/ontology\/[^/]+\/draft\/settings$/,
    /^\/api\/sparql\/[^/]+\/queries\/[^/]+$/,
  ],
  DELETE: [
    /^\/api\/ontology\/[^/]+\/code-view-cache$/,
    /^\/api\/ontology\/[^/]+\/drafts(?:\/applied)?$/,
    /^\/api\/sparql\/[^/]+\/queries\/[^/]+$/,
    /^\/api\/ontology\/health-report\/batch$/,
    /^\/api\/collaboration\/locks\/[^/]+\/[^/]+$/,
    /^\/api\/dl-query\/jobs\/[^/]+$/,
    /^\/api\/ontology\/[^/]+\/explain-inference\/[^/]+$/,
  ],
};

const edits = {
  POST: [
    /^\/api\/ontology\/(?:mutations|make-siblings-disjoint|upload|upload-by-file-ref|save|reload)\/[^/]+$/,
    /^\/api\/ontology\/[^/]+\/(?:axiom-annotations|code-view-save|redo)$/,
    /^\/api\/ontology\/[^/]+\/(?:change-sets\/[^/]+\/redo|undos\/[^/]+\/redo)$/,
    /^\/api\/ontology\/entity\/[^/]+\/rename$/,
    /^\/api\/ontology\/[^/]+\/expression\/(?:add-property-axiom|delete-property-axiom|add-gca|add-class-axiom)$/,
    /^\/api\/ontology\/metadata\/[^/]+\/(?:annotations|imports|gci|prefixes)$/,
    /^\/api\/ontology\/datatypes\/definitions\/[^/]+$/,
    /^\/api\/ontology\/[^/]+\/health-report\/[^/]+\/issues\/[^/]+\/fix$/,
    /^\/api\/ontology\/[^/]+\/rules(?:\/(?:migrate|import))?$/,
    /^\/api\/ontology\/[^/]+\/(?:drafts\/apply|pull-from-public\/apply)$/,
    /^\/api\/ontology\/[^/]+\/draft-prs(?:\/[^/]+\/(?:approve|reject|update|revert|reapply|restore))?$/,
    /^\/api\/ontology\/[^/]+\/changes\/(?:rollback|[^/]+\/rollback|[^/]+\/subchanges\/[^/]+\/rollback)$/,
    /^\/api\/ontology\/spreadsheet-import\/[^/]+\/(?:commit|rulesets)$/,
    /^\/api\/projects\/[^/]+\/merge\/execute(?:-with-resolutions)?$/,
    /^\/api\/swrl\/[^/]+\/rules(?:\/(?:batch|import|[^/]+\/duplicate))?$/,
    /^\/api\/fuzzy\/[^/]+\/rules$/,
  ],
  PUT: [
    /^\/api\/ontology\/[^/]+\/relation$/,
    /^\/api\/ontology\/metadata\/[^/]+\/(?:annotations|iri|gci\/[^/]+)$/,
    /^\/api\/ontology\/datatypes\/definitions\/[^/]+\/[^/]+$/,
    /^\/api\/ontology\/[^/]+\/rules\/[^/]+$/,
    /^\/api\/ontology\/spreadsheet-import\/[^/]+\/rulesets\/[^/]+$/,
    /^\/api\/(?:swrl|fuzzy)\/[^/]+\/rules\/[^/]+$/,
  ],
  DELETE: [
    /^\/api\/ontology\/[^/]+\/axiom-annotations$/,
    /^\/api\/ontology\/metadata\/[^/]+\/(?:annotations|imports|gci|prefixes)$/,
    /^\/api\/ontology\/datatypes\/definitions\/[^/]+\/[^/]+$/,
    /^\/api\/ontology\/[^/]+\/rules\/[^/]+$/,
    /^\/api\/ontology\/spreadsheet-import\/[^/]+\/rulesets\/[^/]+$/,
    /^\/api\/(?:swrl|fuzzy)\/[^/]+\/rules\/[^/]+$/,
  ],
};

export function classifyEditRequest(method, path, query = '') {
  if (!['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ||
      typeof path !== 'string' || !path.startsWith('/api/') ||
      /[%;\\]/.test(path) || path.split('/').some(part => part === '.' || part === '..')) {
    return 'blocked';
  }
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return 'read';
  if (method === 'POST' &&
      /^\/api\/ontology\/[^/]+\/changes\/(?:rollback|[^/]+\/rollback|[^/]+\/subchanges\/[^/]+\/rollback)$/.test(path) &&
      typeof query === 'string') {
    const dryRun = new URLSearchParams(query).getAll('dryRun');
    if (dryRun.length === 1 && dryRun[0].toLowerCase() === 'true') return 'read';
  }
  if (reads[method]?.some(pattern => pattern.test(path))) return 'read';
  if (edits[method]?.some(pattern => pattern.test(path))) return 'edit';
  return 'blocked';
}
