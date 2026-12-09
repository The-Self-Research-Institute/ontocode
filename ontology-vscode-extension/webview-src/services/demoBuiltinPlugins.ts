import type React from 'react';

export const demoBuiltinIds: string[] = [];

export async function loadDemoBuiltin(
  _id: string, _baseUrl: string, _local: Storage, _session: Storage,
): Promise<React.ComponentType<any> | null> {
  return null;
}
