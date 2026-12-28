import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyEditRequest } from './edit-routes.mjs';

test('distinguishes known reads, undo and edits', () => {
  for (const [method, path] of [
    ['GET', '/api/ontology/p/status'],
    ['POST', '/api/ontology/p/health-report'],
    ['POST', '/api/sparql/query/p'],
    ['POST', '/api/ontology/graph/p/nodes'],
    ['POST', '/api/ontology/graph/p/outline/places'],
    ['POST', '/api/swrl/p/execute'],
    ['POST', '/api/projects/p/merge/analyze'],
    ['POST', '/api/ontology/p/undo'],
  ]) {
    assert.equal(classifyEditRequest(method, path), 'read', method + ' ' + path);
  }
  for (const [method, path] of [
    ['POST', '/api/ontology/mutations/p'],
    ['POST', '/api/ontology/p/code-view-save'],
    ['POST', '/api/ontology/p/redo'],
    ['POST', '/api/ontology/p/health-report/r/issues/i/fix'],
    ['POST', '/api/projects/p/merge/execute'],
    ['PUT', '/api/ontology/p/relation'],
    ['DELETE', '/api/ontology/metadata/p/prefixes'],
  ]) {
    assert.equal(classifyEditRequest(method, path), 'edit', method + ' ' + path);
  }
});

test('does not silently allow unclassified writes or ambiguous paths', () => {
  for (const [method, path] of [
    ['POST', '/api/ontology/p/unknown'],
    ['POST', '/api/ontology/graph/p/other'],
    ['PATCH', '/api/ontology/p/rules'],
    ['POST', '/api/ontology/mutations/p;other'],
    ['POST', '/api/ontology/../mutations/p'],
    ['GET', '/api/ontology/%2e%2e/p'],
  ]) {
    assert.equal(classifyEditRequest(method, path), 'blocked', method + ' ' + path);
  }
});

test('does not charge rollback previews but treats a real rollback as an edit', () => {
  const path = '/api/ontology/p/changes/c/rollback';
  assert.equal(classifyEditRequest('POST', path, 'dryRun=true'), 'read');
  assert.equal(classifyEditRequest('POST', path, 'dryRun=false'), 'edit');
  assert.equal(classifyEditRequest('POST', path, 'dryRun=true&dryRun=false'), 'edit');
});
