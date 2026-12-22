import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { COMMUNITIES } from './constants';
import type { LatLng } from './types';

/** A position up to this old is good enough for pinning a pickup address. */
const MAX_AGE_MS = 5 * 60_000;
/** Give up on a fresh position after this long. */
const POSITION_TIMEOUT_MS = 10_000;
/** Give up on turning coordinates into an address after this long; the pin is already set. */
const ADDRESS_TIMEOUT_MS = 6_000;

export class LocationDeniedError extends Error {}

export type FoundAddress = { street: string | null; community: string | null };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * The device's position, as fast as possible: a recent cached fix when there is one,
 * otherwise a quick network/Wi-Fi fix rather than waiting for GPS.
 */
export async function locateMe(): Promise<LatLng> {
  if (Platform.OS === 'web') {
    // Ask the browser directly: expo-location's web permission request takes a separate,
    // uncached fix before the real one, which doubles the wait on iPhone Safari.
    if (!('geolocation' in navigator)) throw new LocationDeniedError();
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        (e) => reject(e.code === e.PERMISSION_DENIED ? new LocationDeniedError() : new Error(e.message)),
        { enableHighAccuracy: false, maximumAge: MAX_AGE_MS, timeout: POSITION_TIMEOUT_MS },
      );
    });
  }

  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new LocationDeniedError();
  const recent = await Location.getLastKnownPositionAsync({ maxAge: MAX_AGE_MS, requiredAccuracy: 100 }).catch(() => null);
  const pos =
    recent ??
    (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), POSITION_TIMEOUT_MS));
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** The first of `names` that matches one of our communities (accents and case ignored). */
export function matchCommunity(names: (string | null | undefined)[]): string | null {
  for (const name of names) {
    if (!name) continue;
    const n = normalize(name);
    const hit = COMMUNITIES.find((c) => normalize(c) === n);
    if (hit) return hit;
  }
  return null;
}

type NominatimAddress = Partial<
  Record<'road' | 'house_number' | 'neighbourhood' | 'suburb' | 'village' | 'town' | 'city' | 'hamlet', string>
>;

/** OpenStreetMap's free reverse geocoder; used on the web, where the device geocoder isn't available. */
async function nominatim({ lat, lng }: LatLng): Promise<FoundAddress> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=es&lat=${lat}&lon=${lng}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Address lookup failed (${res.status})`);
  const a = ((await res.json()) as { address?: NominatimAddress }).address ?? {};
  return {
    street: [a.road, a.house_number].filter(Boolean).join(' ') || null,
    community: matchCommunity([a.village, a.town, a.city, a.suburb, a.neighbourhood, a.hamlet]),
  };
}

/** Street and community for a position, or nulls if it can't be found in time. */
export async function addressFor(pos: LatLng): Promise<FoundAddress> {
  const lookup = async (): Promise<FoundAddress> => {
    if (Platform.OS !== 'web') {
      const [place] = await Location.reverseGeocodeAsync({ latitude: pos.lat, longitude: pos.lng }).catch(() => []);
      if (place?.street) {
        return {
          street: [place.street, place.streetNumber].filter(Boolean).join(' '),
          community: matchCommunity([place.city, place.district, place.subregion, place.name]),
        };
      }
    }
    return nominatim(pos);
  };
  return withTimeout(lookup(), ADDRESS_TIMEOUT_MS).catch(() => ({ street: null, community: null }));
}

/** The service area: the north shore from Jocotepec to Chapala, with a little margin. */
const SERVICE_AREA = { west: -103.5, east: -103.1, south: 20.2, north: 20.4 };

export function inServiceArea(pos: LatLng) {
  return (
    pos.lng >= SERVICE_AREA.west && pos.lng <= SERVICE_AREA.east && pos.lat >= SERVICE_AREA.south && pos.lat <= SERVICE_AREA.north
  );
}

export type AddressCheck =
  | { status: 'found'; pos: LatLng }
  /** no such street on the map inside the service area */
  | { status: 'notFound' }
  /** the map service couldn't be reached; don't hold the donor up for that */
  | { status: 'unavailable' };

async function searchMap(query: string): Promise<LatLng | null> {
  const { west, north, east, south } = SERVICE_AREA;
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=mx&bounded=1' +
    `&viewbox=${west},${north},${east},${south}&accept-language=es&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Address search failed (${res.status})`);
  const [hit] = (await res.json()) as { lat: string; lon: string }[];
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

/** Communities the map knows under another name: West Ajijic is part of Ajijic on OpenStreetMap. */
const MAP_PLACE: Record<string, string> = { 'West Ajijic': 'Ajijic' };

/** True when the map's name for a place is how it lists the community the donor picked. */
export function sameMapPlace(picked: string, found: string) {
  return (MAP_PLACE[picked] ?? picked) === found;
}

/**
 * Checks a typed pickup address against OpenStreetMap, so a made-up street doesn't end up on
 * a driver's route. Tries the address as typed, then just the street (house numbers are
 * rarely mapped at Lakeside), always inside the service area.
 */
export async function checkAddress(address: string, community: string): Promise<AddressCheck> {
  const typed = address.trim();
  const place = MAP_PLACE[community] ?? community;
  // "Calle Colón 12, int. 3" → "Calle Colón"
  const street = typed.split(',')[0].replace(/\s*(#|no\.?|núm\.?|num\.?)?\s*\d+[a-zA-Z]?\b.*$/i, '').trim();
  try {
    const pos = await withTimeout(
      (async () => (await searchMap(`${typed}, ${place}`)) ?? (street && street !== typed ? searchMap(`${street}, ${place}`) : null))(),
      ADDRESS_TIMEOUT_MS,
    );
    return pos ? { status: 'found', pos } : { status: 'notFound' };
  } catch {
    return { status: 'unavailable' };
  }
}
