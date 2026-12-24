import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installResources } from '../src/services/install.js';
import type { RegistryItem } from '../src/schemas/registry.js';

const item: RegistryItem = {
  name: 'Agent notes',
  description: 'Instructions',
  type: 'instructions',
  tags: [],
  files: [{ source: 'resources/agents.md', targets: { codex: 'AGENTS.md' } }],
};
let directory = '';
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = '';
});

describe('installResources', () => {
  it('preserves downloaded bytes when installing', async () => {
    directory = await mkdtemp(join(tmpdir(), 'dotagents-cli-'));
    const fetcher = vi.fn(async () => new Response(new Uint8Array([0, 255, 7])));
    await expect(installResources([['agents', item]], 'codex', 'https://registry.test/ref', directory, fetcher))
      .resolves.toBe(1);
    expect([...await readFile(join(directory, 'AGENTS.md'))]).toEqual([0, 255, 7]);
  });

  it('starts all downloads concurrently before waiting for responses', async () => {
    directory = await mkdtemp(join(tmpdir(), 'dotagents-cli-'));
    const twoFiles: RegistryItem = {
      ...item,
      files: [
        { source: 'resources/one.md', targets: { codex: 'one.md' } },
        { source: 'resources/two.md', targets: { codex: 'two.md' } },
      ],
    };
    const pending: Array<(response: Response) => void> = [];
    let allStarted!: () => void;
    const started = new Promise<void>((resolve) => { allStarted = resolve; });
    const fetcher = vi.fn(() => new Promise<Response>((resolve) => {
      pending.push(resolve);
      if (pending.length === 2) allStarted();
    }));

    const install = installResources(
      [['agents', twoFiles]],
      'codex',
      'https://registry.test/ref',
      directory,
      fetcher,
    );

    await started;
    expect(fetcher).toHaveBeenCalledTimes(2);
    pending.forEach((resolve, index) => resolve(new Response(`file ${index}`)));
    await expect(install).resolves.toBe(2);
  });

  it('rejects traversal', async () => {
    directory = await mkdtemp(join(tmpdir(), 'dotagents-cli-'));
    const unsafe: RegistryItem = {
      ...item,
      files: [{ source: '../outside', targets: { codex: 'AGENTS.md' } }],
    };
    await expect(installResources([['agents', unsafe]], 'codex', 'https://registry.test/ref', directory))
      .rejects.toThrow('Unsafe source path');
  });

  it('refuses to overwrite an existing file', async () => {
    directory = await mkdtemp(join(tmpdir(), 'dotagents-cli-'));
    await writeFile(join(directory, 'AGENTS.md'), 'keep this');
    await expect(installResources(
      [['agents', item]],
      'codex',
      'https://registry.test/ref',
      directory,
      async () => new Response('new content'),
    )).rejects.toThrow('Refusing to overwrite');
    expect(await readFile(join(directory, 'AGENTS.md'), 'utf8')).toBe('keep this');
  });
});
