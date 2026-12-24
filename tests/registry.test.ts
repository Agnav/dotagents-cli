import { describe, expect, it, vi } from 'vitest';
import { fetchRegistry } from '../src/services/registry.js';

describe('fetchRegistry', () => {
  it('validates a v2 registry with profiles', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      version: 2,
      items: {
        agents: {
          name: 'Agents',
          description: 'Instructions',
          type: 'instructions',
          tags: [],
          files: [{ source: 'resources/agents.md', targets: { codex: 'AGENTS.md' } }],
        },
      },
      profiles: { minimal: ['agents'] },
    })));
    const registry = await fetchRegistry('https://registry.test/registry.json', fetcher);
    expect(registry.profiles.minimal).toEqual(['agents']);
  });

  it('rejects unsupported manifest versions', async () => {
    await expect(fetchRegistry('https://registry.test/registry.json', async () =>
      new Response(JSON.stringify({ version: 1, items: {} })),
    )).rejects.toThrow('Invalid registry');
  });
});
