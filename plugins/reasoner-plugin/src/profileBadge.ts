import type { ProfileResult } from './profileCheck';

export const PROFILE_BADGE: Record<ProfileResult['state'], string> = {
  conforms: 'bg-green-100 text-green-800',
  violates: 'bg-red-100 text-red-800',
  indeterminate: 'bg-amber-100 text-amber-800',
};
