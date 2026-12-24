#!/usr/bin/env node
import { Command } from 'commander';
import * as p from '@clack/prompts';
import { getRegistryConfig } from './config.js';
import { installResources } from './services/install.js';
import { fetchRegistry } from './services/registry.js';
import type { Harness, ResourceCategory, RegistryItem } from './schemas/registry.js';

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const harnesses: Harness[] = ['opencode', 'claude-code', 'codex'];
const categoryLabels: Record<ResourceCategory, string> = {
  skills: 'Skills',
  instructions: 'Agents',
  commands: 'Commands',
  configuration: 'Configs',
};

const program = new Command();
program
  .name('dtg')
  .description('Select and install resources from a dotagents registry.')
  .option('--harness <harness>', 'Target harness (opencode, claude-code, codex)')
  .option('--profile <profile>', 'Install a registry-defined profile');

async function run(
  category?: ResourceCategory,
  profileMode = false,
  selectedHarness?: Harness,
): Promise<void> {
  const options = program.opts<{ harness?: string; profile?: string }>();
  const config = getRegistryConfig();
  const registry = await fetchRegistry(config.manifestUrl);

  const harness = selectedHarness ?? await chooseHarness(options.harness);
  if (!harness) return;

  let items: Array<[string, RegistryItem]>;
  if (profileMode) {
    const profileName = options.profile ?? await chooseProfile(registry.profiles);
    if (!profileName) return;
    if (profileName === 'custom') {
      const customItems = await chooseCustomResources(registry.items, harness);
      if (!customItems) return;
      items = customItems;
    } else {
      const ids = registry.profiles[profileName];
      if (!ids) throw new Error(`Profile "${profileName}" is not defined in the registry.`);
      items = ids.map((id) => {
        const item = registry.items[id];
        if (!item) throw new Error(`Profile "${profileName}" references unknown resource "${id}".`);
        return [id, item];
      });
    }
  } else {
    const matching = Object.entries(registry.items).filter(([, item]) => item.type === category);
    if (matching.length === 0) throw new Error(`The registry has no ${categoryLabels[category!].toLowerCase()} resources.`);
    const selected = await p.multiselect({
      message: `Choose ${categoryLabels[category!].toLowerCase()} to install`,
      options: matching.map(([value, item]) => ({
        value,
        label: item.name,
        hint: item.description,
      })),
      required: true,
    });
    if (p.isCancel(selected)) return;
    items = selected.map((id) => [id, registry.items[id]!]);
  }

  if (!items.length) throw new Error('The selected profile has no resources.');
  const installed = await installResources(items, harness, config.baseUrl, process.cwd());
  p.outro(`Installed ${installed} file${installed === 1 ? '' : 's'} for ${harness}.`);
}

async function chooseHarness(value?: string): Promise<Harness | undefined> {
  if (value) {
    if (!harnesses.includes(value as Harness)) {
      throw new Error(`Unknown harness "${value}". Choose: ${harnesses.join(', ')}.`);
    }
    return value as Harness;
  }
  const chosen = await p.select({
    message: 'Choose a harness',
    options: harnesses.map((harness) => ({ value: harness, label: harness })),
  });
  return p.isCancel(chosen) ? undefined : chosen;
}

async function chooseProfile(profiles: Record<string, string[]>): Promise<string | undefined> {
  const names = ['custom', ...Object.keys(profiles).filter((name) => name !== 'custom')];
  const selected = await p.select({
    message: 'Choose a profile',
    options: names.map((value) => ({ value, label: value })),
  });
  return p.isCancel(selected) ? undefined : selected;
}

async function chooseCustomResources(
  registryItems: Record<string, RegistryItem>,
  harness: Harness,
): Promise<Array<[string, RegistryItem]> | undefined> {
  const selected: Array<[string, RegistryItem]> = [];
  for (const category of ['skills', 'commands', 'instructions'] satisfies ResourceCategory[]) {
    const available = Object.entries(registryItems).filter(
      ([, item]) => item.type === category && item.files.some((file) => file.targets[harness]),
    );
    if (!available.length) {
      if (category === 'instructions') {
        throw new Error(`No agents are available for the ${harness} harness.`);
      }
      p.log.warn(`No ${categoryLabels[category].toLowerCase()} are available for ${harness}.`);
      continue;
    }
    const choices = await p.multiselect({
      message: `Choose ${categoryLabels[category].toLowerCase()}`,
      options: available.map(([value, item]) => ({
        value,
        label: item.name,
        hint: item.description,
      })),
      required: true,
    });
    if (p.isCancel(choices)) return undefined;
    selected.push(...choices.map((id) => [id, registryItems[id]!] as [string, RegistryItem]));
  }

  const configs = Object.entries(registryItems).filter(
    ([, item]) => item.type === 'configuration' && item.files.some((file) => file.targets[harness]),
  );
  if (configs.length !== 1) {
    throw new Error(`Expected exactly one config for ${harness}, but found ${configs.length}.`);
  }
  selected.push(configs[0]!);
  return selected;
}

function addCategoryCommand(name: string, category: ResourceCategory): void {
  program.command(name).description(`Select and install ${categoryLabels[category].toLowerCase()}.`)
    .action(async () => run(category));
}

program.command('init')
  .description('Choose a profile and install its resources.')
  .action(async () => run(undefined, true));
addCategoryCommand('skills', 'skills');
addCategoryCommand('agents', 'instructions');
addCategoryCommand('commands', 'commands');
addCategoryCommand('configs', 'configuration');
program.command('list')
  .description('Choose a resource category and install resources from it.')
  .action(async () => {
    const options = program.opts<{ harness?: string }>();
    const harness = await chooseHarness(options.harness);
    if (!harness) return;
    const selected = await p.select({
      message: 'Choose a resource category',
      options: Object.entries(categoryLabels).map(([value, label]) => ({ value, label })),
    });
    if (p.isCancel(selected)) return;
    await run(selected as ResourceCategory, false, harness);
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  p.cancel(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
