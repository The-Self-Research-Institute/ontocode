const configuredPrefix = import.meta.env.VITE_ONTOCODE_DEMO_PREFIX || '';

export const demoPrefix = configuredPrefix.replace(/\/+$/, '');

export const isScopedDemo = (): boolean => demoPrefix !== '';

export function appPath(path: string): string {
  return `${demoPrefix}${path.startsWith('/') ? path : `/${path}`}`;
}

export function stripAppPrefix(path: string): string | null {
  if (!demoPrefix) { return path; }
  if (path === demoPrefix) { return '/'; }
  return path.startsWith(`${demoPrefix}/`) ? path.slice(demoPrefix.length) : null;
}
