import type { NooklyUser } from '../types';
export type Experience = 'guest' | 'landlord' | 'student' | 'family' | 'single' | 'unsupported';
export function experience(user: NooklyUser | null): Experience {
  if (!user) return 'guest';
  if (user.userMode === 'landlord') return 'landlord';
  if (user.userMode === 'student') return 'student';
  if (user.userMode !== 'tenant') return 'unsupported';
  if (user.tenantType === 'student') return 'student';
  if (user.tenantType === 'family') return 'family';
  return 'single';
}
export const isTenant = (user: NooklyUser | null) => ['student','family','single'].includes(experience(user));
export const isStudent = (user: NooklyUser | null) => experience(user) === 'student';
export const isLandlord = (user: NooklyUser | null) => experience(user) === 'landlord';
export const canBrowse = (user: NooklyUser | null) => !user || isTenant(user);
export const canMatch = canBrowse;
export const homeFor = (user: NooklyUser | null) => isLandlord(user) ? '/landlord/home' : canBrowse(user) ? '/' : '/account';
export function afterLogin(user: NooklyUser, requested: string): string {
  if (isLandlord(user)) return ['/landlord','/landlord/home','/landlord/requests','/account'].includes(requested) ? requested : '/landlord/home';
  if (!isTenant(user)) return '/account';
  return /^\/(?:properties\/[A-Za-z0-9._-]+|account|match|my-requests|explore|map|saved)$/.test(requested) ? requested : '/';
}
