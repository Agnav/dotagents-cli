const REGISTRY_HOST = 'https://raw.githubusercontent.com';
const MANIFEST_FILENAME = 'registry.json';

export const registryEnvironmentVariables = {
  owner: 'DEV_CLI_REGISTRY_OWNER',
  repository: 'DEV_CLI_REGISTRY_REPOSITORY',
  ref: 'DEV_CLI_REGISTRY_REF',
} as const;

export interface RegistryConfig {
  /** Base URL in the form https://raw.githubusercontent.com/<owner>/<repository>/<ref>. */
  baseUrl: string;
  /** URL of the registry manifest, derived from the base URL. */
  manifestUrl: string;
}

function readRequiredEnvironmentVariable(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function encodeRef(ref: string): string {
  return ref
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Resolves the registry configuration from the environment.
 *
 * The registry repository is not hardcoded in the CLI; it must be supplied
 * through the DEV_CLI_REGISTRY_* environment variables.
 */
export function getRegistryConfig(env: NodeJS.ProcessEnv = process.env): RegistryConfig {
  const owner = readRequiredEnvironmentVariable(env, registryEnvironmentVariables.owner);
  const repository = readRequiredEnvironmentVariable(
    env,
    registryEnvironmentVariables.repository,
  );
  const ref = readRequiredEnvironmentVariable(env, registryEnvironmentVariables.ref);

  const baseUrl = [
    REGISTRY_HOST,
    encodeURIComponent(owner),
    encodeURIComponent(repository),
    encodeRef(ref),
  ].join('/');

  return {
    baseUrl,
    manifestUrl: `${baseUrl}/${MANIFEST_FILENAME}`,
  };
}
