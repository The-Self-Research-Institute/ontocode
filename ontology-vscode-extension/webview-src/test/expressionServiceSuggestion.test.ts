import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/apiClient', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));
vi.mock('../services/ontologyMutationService', () => ({
  default: { isPrivateEditMode: () => false },
}));
vi.mock('../utils/desktop', () => ({ isDesktop: () => false }));

import apiClient from '../services/apiClient';
import expressionService from '../services/expressionService';

const post = apiClient.post as unknown as ReturnType<typeof vi.fn>;

describe('expressionService.parseExpression failures', () => {
  it('returns the server message and suggestion instead of throwing', async () => {
    post.mockRejectedValueOnce(Object.assign(new Error('bad'), {
      status: 400,
      data: { success: false, error: "'has' isn't a name in this ontology.", suggestion: "'has x' exactly 1" },
    }));

    await expect(expressionService.parseExpression('p', 'has x exactly 1')).resolves.toEqual(expect.objectContaining({
      success: false,
      error: "'has' isn't a name in this ontology.",
      suggestion: "'has x' exactly 1",
    }));
  });

  it('still throws errors that are not parse results', async () => {
    post.mockRejectedValueOnce(Object.assign(new Error('Network error'), { status: 0 }));

    await expect(expressionService.parseExpression('p', 'A')).rejects.toThrow('Network error');
  });
});
