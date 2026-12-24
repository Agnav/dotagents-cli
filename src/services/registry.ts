import { registrySchema } from '../schemas/registry.js';
import type { Registry } from '../schemas/registry.js';

export async function fetchRegistry(url: string, fetcher: typeof fetch = fetch): Promise<Registry> {
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Could not fetch registry (HTTP ${response.status}).`);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('Registry response is not valid JSON.');
  }
  const result = registrySchema.safeParse(data);
  if (!result.success) {
    throw new Error(`Invalid registry: ${result.error.issues.map((issue) => issue.message).join('; ')}`);
  }
  return result.data;
}
