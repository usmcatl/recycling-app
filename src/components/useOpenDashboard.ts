import { router } from 'expo-router';
import { useState } from 'react';
import type { Role } from '@/lib/types';
import { useSession } from '@/providers/session';
import { homeHref } from './nav';

/** True when the profile has what that role needs: a pickup address or pin (donor), vehicle details (driver). */
export function hasRoleDetails(
  profile: { address: string | null; lat: number | null; vehicle_make: string | null; vehicle_plate: string | null },
  role: Role,
) {
  return role === 'donor' ? !!profile.address || profile.lat != null : !!(profile.vehicle_make && profile.vehicle_plate);
}

/**
 * Opens the donor or driver dashboard from the Home screen. The first time someone picks a
 * role they haven't set up, it opens profile setup for that role instead.
 */
export function useOpenDashboard() {
  const { profile, saveProfile } = useSession();
  const [busy, setBusy] = useState(false);

  async function open(role: Role) {
    if (!profile || busy) return;
    if (!hasRoleDetails(profile, role)) {
      router.push({ pathname: '/profile-setup', params: { edit: '1', role } });
      return;
    }
    setBusy(true);
    try {
      if (profile.role !== role) await saveProfile({ ...profile, role });
      router.push(homeHref(role));
    } finally {
      setBusy(false);
    }
  }

  return { open, busy };
}
