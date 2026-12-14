import type { ComponentProps } from 'react';
import type { MaterialIcons } from '@expo/vector-icons';
import { colors } from '@/theme';
import type { LatLng, MaterialId, RequestStatus } from './types';

type IconName = ComponentProps<typeof MaterialIcons>['name'];

/** Map centre for the Lakeside area (Ajijic). */
export const LAKESIDE_CENTER: LatLng = { lat: 20.2996, lng: -103.261 };

/**
 * Drop-off point for drivers.
 * TODO: replace with the Ajijic Recycling Center's exact address and coordinates.
 */
export const RECYCLING_CENTER = {
  name: 'Ajijic Recycling Center',
  address: 'Ajijic, Jalisco',
  location: { lat: 20.2996, lng: -103.261 } as LatLng,
};

/** Communities along the north shore of Lake Chapala, in alphabetical order. */
export const COMMUNITIES = [
  'Ajijic',
  'Chapala',
  'Chula Vista',
  'El Chante',
  'Jocotepec',
  'La Floresta',
  'Riberas del Pilar',
  'San Antonio Tlayacapan',
  'San Juan Cosalá',
  'Vista del Lago',
] as const;

/** Rough weight used to estimate a request before the driver weighs it. */
export const KG_PER_BAG = 5;

export const MATERIALS: {
  id: Exclude<MaterialId, 'other'>;
  icon: IconName;
  tint: string;
  iconColor: string;
}[] = [
  { id: 'mixed', icon: 'recycling', tint: colors.secondaryContainer, iconColor: colors.primary },
  { id: 'paper', icon: 'description', tint: colors.secondaryContainer, iconColor: colors.primary },
  { id: 'plastic', icon: 'water-drop', tint: colors.tertiaryFixed, iconColor: colors.tertiary },
  { id: 'glass', icon: 'wine-bar', tint: '#d7f3ef', iconColor: colors.primaryContainer },
  { id: 'metal', icon: 'category', tint: colors.amberContainer, iconColor: colors.amber },
  { id: 'ewaste', icon: 'devices', tint: colors.surfaceContainerHigh, iconColor: colors.tertiaryContainer },
  { id: 'books', icon: 'menu-book', tint: colors.amberContainer, iconColor: colors.amber },
];

export type Community = (typeof COMMUNITIES)[number];

/**
 * Which weekday each community's route runs (0 = Sunday … 6 = Saturday).
 * TODO: placeholder days. Set these to match when the Ajijic Recycling Center receives
 * deliveries. Communities can share a day; each community on a day is its own route.
 */
export const ROUTE_SCHEDULE: Record<Community, number> = {
  Ajijic: 2,
  'La Floresta': 2,
  'San Antonio Tlayacapan': 3,
  'Riberas del Pilar': 3,
  Chapala: 4,
  'Vista del Lago': 4,
  'Chula Vista': 4,
  'San Juan Cosalá': 5,
  'El Chante': 5,
  Jocotepec: 5,
};

/** Changes to a route day lock at this hour (24h) the night before, so drivers can plan. */
export const CUTOFF_HOUR = 20;

/** From this hour (24h) the night before, open routes with stops are flagged to drivers as urgent. */
export const URGENT_HOUR = 18;

/** Bags/boxes per stop when the route's driver hasn't set their own limit (or there's no driver yet). */
export const DEFAULT_BAG_LIMIT = 3;

/** In-person pickups: minutes a driver waits after arriving before they may mark a no-show. */
export const NO_SHOW_WAIT_MINUTES = 5;

/** Yes/no feedback questions after a stop, keyed by who the feedback is about. */
export const FEEDBACK_QUESTIONS = {
  driver: ['pickedUp', 'onTime', 'problem'],
  donor: ['bagsReady', 'asListed', 'problem'],
} as const;

export const ACTIVE_STATUSES: RequestStatus[] = ['open', 'claimed', 'en_route', 'picked_up'];

/** Impact levels by total kg diverted. Each level has one leaf color, used everywhere it appears. */
export const BADGES = [
  { id: 'seedling', minKg: 0, color: '#6e8f1f' },
  { id: 'sprout', minKg: 25, color: '#3f8f4f' },
  { id: 'guardian', minKg: 100, color: '#00695c' },
  { id: 'goldLeaf', minKg: 250, color: '#b8901f' },
] as const;

export type BadgeId = (typeof BADGES)[number]['id'];

export function badgeFor(kg: number) {
  let current: (typeof BADGES)[number] = BADGES[0];
  for (const b of BADGES) if (kg >= b.minKg) current = b;
  const next = BADGES[BADGES.indexOf(current) + 1] ?? null;
  const progress = next ? (kg - current.minKg) / (next.minKg - current.minKg) : 1;
  return { current, next, progress, remainingKg: next ? next.minKg - kg : 0 };
}

/**
 * The Recycle Connect program coordinator's inbox, for Help's "Email us" button.
 * TODO: set once the coordinator address is created; until then Help shows no button, so
 * nobody's question goes to a mailbox that doesn't exist or belongs to someone else.
 */
export const SUPPORT_EMAIL: string | null = null;
