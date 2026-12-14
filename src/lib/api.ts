import { demoApi } from './api-demo';
import { isSupabaseConfigured, supabaseApi } from './api-supabase';
import type {
  AppNotification,
  CommunityStats,
  FeedbackEntry,
  LatLng,
  LeaderboardRow,
  PickupRequest,
  Profile,
  ProfileInput,
  Rating,
  RequestDraft,
  RequestEdit,
  Reputation,
  Route,
  ScheduleDay,
} from './types';

/**
 * Everything the screens need from the backend. Implemented by Supabase in
 * production and by an on-device demo store when no Supabase keys are set.
 */
export interface Api {
  readonly mode: 'supabase' | 'demo';

  // auth
  currentUserId(): Promise<string | null>;
  /** The email address the current user signed in with. */
  currentEmail(): Promise<string | null>;
  onAuthChange(cb: (userId: string | null) => void): () => void;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;

  // profile
  getMyProfile(): Promise<Profile | null>;
  saveProfile(input: ProfileInput): Promise<Profile>;
  /** Erase the current user's sign-in, profile, requests and feedback, then sign out. */
  deleteMyAccount(): Promise<void>;

  /** Which weekday each community is collected. Readable without signing in. */
  schedule(): Promise<ScheduleDay[]>;

  // inbox
  listNotifications(): Promise<AppNotification[]>;
  unreadNotifications(): Promise<number>;
  markNotificationsRead(): Promise<void>;

  // donor
  createRequest(draft: RequestDraft): Promise<PickupRequest>;
  /** Most bags/boxes one stop may have on a community's route that day (set by its driver). */
  bagLimit(community: string, routeDate: string): Promise<number>;
  /** A community's route dates, from today on, whose route has already started or finished. */
  closedRouteDates(community: string): Promise<string[]>;
  listMyRequests(): Promise<PickupRequest[]>;
  cancelRequest(id: string): Promise<void>;
  /** Change a request that hasn't reached its cutoff (and has not been started). */
  updateRequest(id: string, edit: RequestEdit): Promise<PickupRequest>;

  // shared
  getRequest(id: string): Promise<PickupRequest | null>;
  subscribeRequest(id: string, cb: (r: PickupRequest) => void): () => void;
  /** Turn a stored photo reference into something an <Image> can show. */
  photoUrl(ref: string): Promise<string | null>;

  // driver: routes
  /** Routes from today through `days` ahead, with stop counts. */
  routeBoard(days: number): Promise<Route[]>;
  getRoute(id: string): Promise<Route | null>;
  listRouteStops(routeId: string): Promise<PickupRequest[]>;
  /** Communities this driver holds every week. */
  listMyCommitments(): Promise<string[]>;
  subscribeRoutes(cb: () => void): () => void;
  claimRoute(routeId: string, everyWeek: boolean): Promise<void>;
  skipRoute(routeId: string): Promise<void>;
  endCommitment(community: string): Promise<void>;
  startRoute(routeId: string): Promise<void>;
  completeRoute(routeId: string): Promise<void>;
  /** Stops this driver has handled (history). */
  listMyStops(): Promise<PickupRequest[]>;

  // driver: stops
  markArrived(requestId: string): Promise<void>;
  markContacted(requestId: string): Promise<void>;
  /** Upload a photo of the bags; returns a reference to pass to collect/noShow. */
  uploadPhoto(requestId: string, localUri: string): Promise<string>;
  collectStop(requestId: string, opts: { kg?: number; photo?: string }): Promise<void>;
  noShowStop(requestId: string, opts: { note: string; photo?: string }): Promise<void>;

  // driver: location (shared only while a route is in progress)
  updateLocation(pos: LatLng): Promise<void>;
  getDriverLocation(driverId: string): Promise<LatLng | null>;
  subscribeDriverLocation(driverId: string, cb: (pos: LatLng) => void): () => void;

  // feedback & reputation
  /** Private yes/no feedback on the other person after a stop. */
  rate(requestId: string, answers: Record<string, boolean>, comment: string | null): Promise<void>;
  /** The feedback the current user gave on a request, if any. */
  myRating(requestId: string): Promise<Rating | null>;
  reputation(userIds: string[]): Promise<Record<string, Reputation>>;

  // impact
  leaderboard(period: 'month' | 'all'): Promise<LeaderboardRow[]>;
  communityStats(): Promise<CommunityStats>;

  // coordinator (needs profiles.is_coordinator; the database refuses everyone else)
  /** Every pickup request, newest first. */
  adminPickups(): Promise<PickupRequest[]>;
  /** Everyone who has signed up, by name. */
  adminPeople(): Promise<Profile[]>;
  /** All feedback, newest first. */
  adminFeedback(): Promise<FeedbackEntry[]>;
  /** Give a route that hasn't started to a driver; null puts it back up for grabs. */
  adminAssignRoute(routeId: string, driverId: string | null): Promise<void>;
  /** Cancel a pickup that hasn't been collected; the donor sees the reason. */
  adminCancelRequest(requestId: string, note: string): Promise<void>;
  /** Pause or resume an account. Pausing a driver hands back their routes that haven't started. */
  adminSetPaused(userId: string, paused: boolean): Promise<void>;
  /** Erase a person's sign-in, profile, requests and feedback. */
  adminRemoveUser(userId: string): Promise<void>;
  /** Change a community's collection weekday, or switch its collection off. */
  adminSetRouteDay(community: string, weekday: number, active: boolean): Promise<void>;

  /** Demo mode only: finish a donor's pickup with a sample driver so testers can reach feedback. */
  demoCompletePickup?(requestId: string): Promise<void>;
}

export const api: Api = isSupabaseConfigured ? supabaseApi : demoApi;
