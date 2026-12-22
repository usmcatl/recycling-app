import type { TFunction } from 'i18next';

/**
 * What went wrong, in words a donor or driver can act on. The database and the network
 * answer in English developer terms ("This route has already started"); each known one is
 * mapped to a translated message that also says what to do next.
 */
export type FriendlyError = {
  message: string;
  /** the request can be fixed by picking another route day */
  pickAnotherDay?: boolean;
};

const RULES: { match: RegExp; key: string; pickAnotherDay?: boolean }[] = [
  { match: /already started/i, key: 'errors.routeStarted', pickAnotherDay: true },
  { match: /not a route day/i, key: 'errors.notRouteDay', pickAnotherDay: true },
  { match: /requests for this day are closed/i, key: 'errors.cutoffPassed', pickAnotherDay: true },
  { match: /up to \d+ bags/i, key: 'errors.bagLimit' },
  { match: /no route serves/i, key: 'errors.noRoute' },
  { match: /no longer available/i, key: 'errors.routeTaken' },
  { match: /route has passed/i, key: 'errors.routePassed' },
  { match: /already holds .* every week/i, key: 'errors.weeklyTaken' },
  { match: /only be started on its day/i, key: 'errors.startDay' },
  { match: /finish every stop/i, key: 'errors.finishStops' },
  { match: /photo of the bags/i, key: 'stop.photoNeeded' },
  { match: /wait \d+ minutes/i, key: 'errors.waitFirst' },
  { match: /call or message the donor/i, key: 'stop.contactFirst' },
  { match: /cannot be cancelled|cannot be skipped/i, key: 'errors.alreadyMoving' },
  { match: /account is paused/i, key: 'errors.paused' },
  { match: /no longer be changed/i, key: 'errors.editClosed' },
  { match: /not an active driver/i, key: 'errors.notDriver' },
  { match: /cannot be paused or removed/i, key: 'errors.coordinatorProtected' },
  { match: /route in progress first/i, key: 'errors.finishRouteFirst' },
  { match: /rate once the pickup is done/i, key: 'errors.feedbackTooSoon' },
  { match: /token has expired|otp.*(expired|invalid)|invalid.*(otp|token)/i, key: 'errors.badCode' },
  { match: /rate limit|too many requests|security purposes/i, key: 'errors.tooMany' },
  { match: /not signed in|jwt|refresh token/i, key: 'errors.signedOut' },
  { match: /failed to fetch|network request failed|networkerror|load failed/i, key: 'errors.offline' },
];

export function friendlyError(e: unknown, t: TFunction): FriendlyError {
  const raw = e instanceof Error ? e.message : String(e);
  const rule = RULES.find((r) => r.match.test(raw));
  if (rule) {
    const limit = raw.match(/up to (\d+) bags/i)?.[1];
    return { message: t(rule.key, { count: Number(limit ?? 0) }), pickAnotherDay: rule.pickAnotherDay };
  }
  return { message: t('errors.generic') };
}
