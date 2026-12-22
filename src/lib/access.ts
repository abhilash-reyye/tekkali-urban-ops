import type { NavSection, UserRole } from '../types/domain';

export function canOpen(section: NavSection, role: UserRole, signedIn: boolean) {
  if (section === 'map' || section === 'recurring' || section === 'land') return true;
  if (!signedIn) return false;
  if (section === 'reports' || section === 'inspections') return true;
  if (section === 'assignments') return role !== 'citizen';
  return role === 'officer';
}
