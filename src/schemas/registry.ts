import { z } from 'zod';

export const harnessSchema = z.enum(['opencode', 'claude-code', 'codex']);
export type Harness = z.infer<typeof harnessSchema>;

export const resourceCategorySchema = z.enum(['skills', 'instructions', 'commands', 'configuration']);
export type ResourceCategory = z.infer<typeof resourceCategorySchema>;

const registryItemSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  type: resourceCategorySchema,
  tags: z.array(z.string()),
  files: z.array(z.object({
    source: z.string().min(1),
    targets: z.partialRecord(harnessSchema, z.string().min(1)),
  })).min(1),
});

export const registrySchema = z.object({
  version: z.literal(2),
  items: z.record(z.string().min(1), registryItemSchema),
  profiles: z.record(z.string().min(1), z.array(z.string().min(1))).optional().default({}),
});

export type Registry = z.infer<typeof registrySchema>;
export type RegistryItem = z.infer<typeof registryItemSchema>;
