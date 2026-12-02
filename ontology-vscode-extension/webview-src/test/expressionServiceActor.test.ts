import { beforeEach, describe, expect, it, vi } from 'vitest';

const privateEdit = vi.hoisted(() => ({ on: false }));

vi.mock('../services/apiClient', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));
vi.mock('../services/ontologyMutationService', () => ({
  default: { isPrivateEditMode: () => privateEdit.on },
}));
vi.mock('../utils/desktop', () => ({ isDesktop: () => false }));
vi.mock('../utils/mutationActor', () => ({
  resolveMutationActor: (_userId?: string, username?: string) => ({ userId: 'user-1', username: username || 'Ana' }),
}));

import apiClient from '../services/apiClient';
import expressionService from '../services/expressionService';

const post = apiClient.post as unknown as ReturnType<typeof vi.fn>;

const query = (call: number) => new URL(String(post.mock.calls[call][0]), 'https://x').searchParams;

describe('expressionService uses the signed-in user id and the current draft scope', () => {
  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({ success: true });
    privateEdit.on = false;
  });

  it('saves a class expression for the user id even when given an email', async () => {
    privateEdit.on = true;

    await expressionService.addClassExpressionAxiom('p1', 'http://x/C', 'SubClassOf', 'p some D', 'ana@example.org', 'Ana');

    expect(query(0).get('userId')).toBe('user-1');
    expect(query(0).get('draft')).toBe('true');
  });

  it('validates in the draft while draft mode is on', async () => {
    privateEdit.on = true;

    await expressionService.parseExpression('p1', 'hasDelivery exactly 1 Delivery');

    expect(String(post.mock.calls[0][0])).toContain('/expression/parse?');
    expect(query(0).get('draft')).toBe('true');
    expect(query(0).get('userId')).toBe('user-1');
  });

  it('validates against the public ontology while draft mode is off', async () => {
    await expressionService.parseExpression('p1', 'hasDelivery exactly 1 Delivery');

    expect(query(0).get('draft')).toBeNull();
  });

  it('validates and saves with the same user and scope', async () => {
    privateEdit.on = true;

    await expressionService.parseExpression('p1', 'p some D');
    await expressionService.addClassExpressionAxiom('p1', 'http://x/C', 'SubClassOf', 'p some D', 'ana@example.org');

    expect(query(0).get('userId')).toBe(query(1).get('userId'));
    expect(query(0).get('draft')).toBe(query(1).get('draft'));
  });
});
