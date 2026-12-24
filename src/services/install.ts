import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { Harness, RegistryItem } from '../schemas/registry.js';

function safeRelativePath(value: string, label: string): string {
  if (isAbsolute(value) || value.includes('\0') || value.split(/[\\/]/).some((part) => part === '..' || part === '.')) {
    throw new Error(`Unsafe ${label} path "${value}".`);
  }
  const normalized = value.replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/')) throw new Error(`Unsafe ${label} path "${value}".`);
  return normalized;
}

export async function installResources(
  items: Array<[string, RegistryItem]>,
  harness: Harness,
  baseUrl: string,
  cwd: string,
  fetcher: typeof fetch = fetch,
): Promise<number> {
  const root = await realpath(cwd);
  const downloads: Array<{ source: string; destination: string }> = [];
  const destinations = new Set<string>();

  for (const [, item] of items) {
    for (const file of item.files) {
      const source = safeRelativePath(file.source, 'source');
      const target = file.targets[harness];
      if (!target) throw new Error(`Resource "${item.name}" has no target for ${harness}.`);
      const safeTarget = safeRelativePath(target, 'destination');
      const destination = resolve(root, safeTarget);
      const rel = relative(root, destination);
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
        throw new Error(`Destination escapes the current directory: "${target}".`);
      }
      if (destinations.has(destination)) throw new Error(`Multiple resources target "${target}".`);
      destinations.add(destination);

      downloads.push({ source, destination });
    }
  }

  const planned = await Promise.all(downloads.map(async ({ source, destination }) => {
    const response = await fetcher(`${baseUrl}/${source.split('/').map(encodeURIComponent).join('/')}`);
    if (!response.ok) throw new Error(`Could not download "${source}" (HTTP ${response.status}).`);
    return { destination, content: await response.arrayBuffer() };
  }));

  for (const entry of planned) {
    const parent = dirname(entry.destination);
    await mkdir(parent, { recursive: true });
    const realParent = await realpath(parent);
    const relParent = relative(root, realParent);
    if (relParent === '..' || relParent.startsWith(`..${sep}`) || isAbsolute(relParent)) {
      throw new Error(`Destination directory escapes the current directory: "${parent}".`);
    }
    try {
      await lstat(entry.destination);
      throw new Error(`Destination already exists: "${relative(root, entry.destination)}". Refusing to overwrite.`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  for (const entry of planned) {
    await writeFile(entry.destination, new Uint8Array(entry.content), { flag: 'wx' });
  }
  return planned.length;
}
