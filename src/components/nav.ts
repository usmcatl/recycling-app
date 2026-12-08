import { router } from 'expo-router';
import type { Role } from '@/lib/types';

/** Each role's home tab. */
export function homeHref(role: Role) {
  return role === 'driver' ? ('/map' as const) : ('/home' as const);
}

/** Back to Home from anywhere: the main screen where you choose the donor or driver dashboard. */
export function goHome() {
  router.dismissTo('/');
}
