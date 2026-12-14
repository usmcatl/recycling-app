import { Redirect } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { confirmAction } from '@/components/confirm';
import { ReputationLine, useReputation } from '@/components/rating';
import { RouteStatusChip, StatusChip, useDateLabel, useMaterialsLabel } from '@/components/requests';
import { Button, Card, Chip, ErrorText, Field, Header, Icon, Loading, Row, Screen, Stat, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { FEEDBACK_QUESTIONS } from '@/lib/constants';
import { friendlyError } from '@/lib/errors';
import { formatKg, formatPlate, weekdayName } from '@/lib/format';
import { setSchedule } from '@/lib/schedule';
import type { FeedbackEntry, PickupRequest, Profile, Route, ScheduleDay } from '@/lib/types';
import { useData } from '@/lib/use-data';
import { useSession } from '@/providers/session';
import { colors, fonts, radius, space } from '@/theme';

type Tab = 'pickups' | 'routes' | 'donors' | 'drivers' | 'feedback' | 'days';
const TABS: Tab[] = ['pickups', 'routes', 'donors', 'drivers', 'feedback', 'days'];

const isDonor = (p: Profile) => !!p.address || p.lat != null;
const isDriver = (p: Profile) => !!(p.vehicle_make && p.vehicle_plate);

/** Runs a coordinator action, shows what went wrong in plain words, then reloads the page's data. */
type Act = (fn: () => Promise<void>) => Promise<boolean>;

/**
 * The program coordinator's page: every pickup by RC number, upcoming routes, every donor and
 * driver, all private feedback, and the collection days. Coordinators can assign a driver,
 * cancel a pickup, pause or remove a person, and change collection days. The database only
 * gives this data, and allows these actions, to coordinators.
 */
export default function Admin() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const [tab, setTab] = useState<Tab>('pickups');
  const [error, setError] = useState<string | null>(null);
  const { data, reload } = useData(async () => {
    const [pickups, people, feedback, routes, schedule] = await Promise.all([
      api.adminPickups(),
      api.adminPeople(),
      api.adminFeedback(),
      api.routeBoard(28),
      api.schedule(),
    ]);
    return { pickups, people, feedback, routes, schedule };
  });

  if (!profile?.is_coordinator) return <Redirect href="/" />;
  if (!data) return <Loading />;

  const act: Act = async (fn) => {
    setError(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(friendlyError(e, t).message);
      return false;
    }
  };

  const donors = data.people.filter(isDonor);
  const drivers = data.people.filter(isDriver);
  const routes = data.routes
    .filter((r) => r.stop_count > 0 || r.driver_id)
    .sort((a, b) => a.route_date.localeCompare(b.route_date) || a.community.localeCompare(b.community));
  const counts: Record<Tab, number> = {
    pickups: data.pickups.length,
    routes: routes.length,
    donors: donors.length,
    drivers: drivers.length,
    feedback: data.feedback.length,
    days: data.schedule.filter((d) => d.active).length,
  };

  return (
    <View style={{ flex: 1 }}>
      <Header title={t('admin.title')} />
      <Screen>
        <Text>{t('admin.body')}</Text>
        <Card tone="low">
          <Row style={{ flexWrap: 'wrap' }}>
            <Stat value={String(data.pickups.length)} label={t('admin.pickups')} />
            <Stat value={String(donors.length)} label={t('admin.donors')} />
            <Stat value={String(drivers.length)} label={t('admin.drivers')} />
            <Stat value={String(data.feedback.length)} label={t('admin.feedback')} />
          </Row>
        </Card>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((id) => {
            const on = id === tab;
            return (
              <Pressable
                key={id}
                onPress={() => {
                  setTab(id);
                  setError(null);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.tab, on && styles.tabOn]}
              >
                <Text style={[styles.tabText, on && { color: colors.onPrimary }]}>
                  {t(`admin.${id}`)} ({counts[id]})
                </Text>
              </Pressable>
            );
          })}
        </View>
        <ErrorText message={error} />
        {tab === 'pickups' ? <Pickups rows={data.pickups} act={act} /> : null}
        {tab === 'routes' ? <Routes rows={routes} drivers={drivers} act={act} /> : null}
        {tab === 'donors' ? <People rows={donors} kind="donor" act={act} /> : null}
        {tab === 'drivers' ? <People rows={drivers} kind="driver" act={act} /> : null}
        {tab === 'feedback' ? <Feedback rows={data.feedback} /> : null}
        {tab === 'days' ? <Days rows={data.schedule} act={act} /> : null}
      </Screen>
    </View>
  );
}

function Empty() {
  const { t } = useTranslation();
  return (
    <Card tone="low">
      <Text>{t('admin.empty')}</Text>
    </Card>
  );
}

function Pickups({ rows, act }: { rows: PickupRequest[]; act: Act }) {
  const { t } = useTranslation();
  // the pickup being cancelled, and the reason typed so far
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const dateLabel = useDateLabel();
  const materials = useMaterialsLabel();
  if (!rows.length) return <Empty />;
  return (
    <>
      {rows.map((r) => (
        <Card key={r.id} style={{ gap: space.xs }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Text variant="title">#{r.case_code}</Text>
            <StatusChip status={r.status} />
          </Row>
          <Text variant="label">
            {dateLabel(r.route_date)} · {r.community}
          </Text>
          <Text variant="bodySmall">
            {t('admin.donor')}: {r.donor?.full_name ?? '—'} · {t('admin.driver')}: {r.driver?.full_name ?? t('admin.noDriver')}
          </Text>
          <Text variant="bodySmall">
            {materials(r.materials, r.other_material)} · {t('common.bags', { count: r.bag_count })} ·{' '}
            {r.actual_kg != null ? t('requestStatus.actual', { kg: formatKg(r.actual_kg) }) : `≈ ${formatKg(r.estimated_kg)} kg`}
          </Text>
          {r.status_note ? (
            <Text variant="bodySmall">
              {t(r.status === 'cancelled' ? 'requestStatus.cancelNote' : 'requestStatus.note')}: {r.status_note}
            </Text>
          ) : null}
          {['open', 'claimed', 'en_route'].includes(r.status) ? (
            cancelling === r.id ? (
              <View style={{ gap: space.sm }}>
                <Field
                  label={t('admin.cancelReason')}
                  hint={t('admin.cancelReasonHint')}
                  value={note}
                  onChangeText={setNote}
                  multiline
                />
                <Button
                  variant="danger"
                  label={t('admin.cancelPickup')}
                  disabled={!note.trim()}
                  onPress={async () => {
                    if (await act(() => api.adminCancelRequest(r.id, note.trim()))) setCancelling(null);
                  }}
                />
                <Button variant="tertiary" label={t('common.back')} onPress={() => setCancelling(null)} />
              </View>
            ) : (
              <Button
                variant="tertiary"
                icon="cancel"
                label={t('admin.cancelPickup')}
                onPress={() => {
                  setNote('');
                  setCancelling(r.id);
                }}
              />
            )
          ) : null}
        </Card>
      ))}
    </>
  );
}

function People({ rows, kind, act }: { rows: Profile[]; kind: 'donor' | 'driver'; act: Act }) {
  const { t } = useTranslation();
  const reputation = useReputation(rows.map((p) => p.id));
  if (!rows.length) return <Empty />;
  return (
    <>
      {rows.map((p) => (
        <Card key={p.id} style={{ gap: space.xs }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Text variant="title">{p.full_name}</Text>
            {p.is_coordinator ? <Chip label={t('admin.coordinator')} tone="tertiary" icon="verified-user" /> : null}
            {p.paused_at ? <Chip label={t('admin.paused')} tone="error" icon="pause-circle" /> : null}
          </Row>
          <Text variant="bodySmall">{[p.community, p.email, p.whatsapp].filter(Boolean).join(' · ')}</Text>
          {kind === 'donor' && p.address ? <Text variant="bodySmall">{p.address}</Text> : null}
          {kind === 'donor' && p.lat == null ? <Chip label={t('admin.notOnMap')} tone="error" icon="wrong-location" /> : null}
          {kind === 'driver' ? (
            <Text variant="bodySmall">
              {[p.vehicle_color, p.vehicle_make, p.vehicle_model].filter(Boolean).join(' ')} · {formatPlate(p)}
            </Text>
          ) : null}
          {p.created_at ? (
            <Text variant="bodySmall">{t('admin.joined', { date: new Date(p.created_at).toLocaleDateString() })}</Text>
          ) : null}
          <ReputationLine reputation={reputation[p.id]} />
          {p.is_coordinator ? null : (
            <>
              <Button
                variant="tertiary"
                icon={p.paused_at ? 'play-circle' : 'pause-circle'}
                label={t(p.paused_at ? 'admin.resume' : 'admin.pause')}
                onPress={() =>
                  p.paused_at
                    ? void act(() => api.adminSetPaused(p.id, false))
                    : confirmAction({
                        title: t('admin.pauseConfirm', { name: p.full_name }),
                        message: t('admin.pauseBody'),
                        yes: t('admin.pause'),
                        no: t('common.back'),
                        onYes: () => void act(() => api.adminSetPaused(p.id, true)),
                      })
                }
              />
              <Button
                variant="tertiary"
                icon="person-remove"
                label={t('admin.remove')}
                onPress={() =>
                  confirmAction({
                    title: t('admin.removeConfirm', { name: p.full_name }),
                    message: t('admin.removeBody'),
                    yes: t('admin.remove'),
                    no: t('common.back'),
                    onYes: () => void act(() => api.adminRemoveUser(p.id)),
                  })
                }
              />
            </>
          )}
        </Card>
      ))}
    </>
  );
}

function Feedback({ rows }: { rows: FeedbackEntry[] }) {
  const { t } = useTranslation();
  if (!rows.length) return <Empty />;
  return (
    <>
      {rows.map((f) => {
        const problem = f.answers.problem === true;
        return (
          <Card key={`${f.request_id}-${f.rater_id}`} tone={problem ? 'high' : 'lowest'} style={{ gap: space.xs }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <Text variant="title">#{f.case_code}</Text>
              {problem ? <Chip label={t('admin.problemReported')} tone="error" icon="report" /> : null}
            </Row>
            <Text variant="label">
              {t(f.ratee_role === 'driver' ? 'admin.aboutDriver' : 'admin.aboutDonor', { rater: f.rater_name, ratee: f.ratee_name })}
            </Text>
            {FEEDBACK_QUESTIONS[f.ratee_role].map((q) =>
              f.answers[q] === undefined ? null : (
                <Row key={q} gap={space.sm}>
                  <Icon
                    name={(q === 'problem' ? !f.answers[q] : f.answers[q]) ? 'check-circle' : 'cancel'}
                    size={16}
                    color={(q === 'problem' ? !f.answers[q] : f.answers[q]) ? colors.primary : colors.error}
                  />
                  <Text variant="bodySmall" style={{ flex: 1 }}>
                    {t(`rating.questions.${q}`)} {f.answers[q] ? t('common.yes') : t('common.no')}
                  </Text>
                </Row>
              ),
            )}
            {f.comment ? <Text variant="bodySmall">“{f.comment}”</Text> : null}
            <Text variant="bodySmall" style={{ color: colors.outline }}>
              {new Date(f.created_at).toLocaleString()}
            </Text>
          </Card>
        );
      })}
    </>
  );
}

function Routes({ rows, drivers, act }: { rows: Route[]; drivers: Profile[]; act: Act }) {
  const { t } = useTranslation();
  const dateLabel = useDateLabel();
  // the route whose driver list is open
  const [picking, setPicking] = useState<string | null>(null);
  if (!rows.length) return <Empty />;
  const nameOf = (id: string | null) => drivers.find((d) => d.id === id)?.full_name ?? null;
  const choices = drivers.filter((d) => !d.paused_at);
  return (
    <>
      <Text variant="bodySmall">{t('admin.routesBody')}</Text>
      {rows.map((r) => {
        const movable = r.status === 'open' || r.status === 'claimed';
        return (
          <Card key={r.id} style={{ gap: space.xs }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <Text variant="title">{r.community}</Text>
              <RouteStatusChip status={r.status} />
            </Row>
            <Text variant="label">
              {dateLabel(r.route_date)} · {t('common.stops', { count: r.stop_count })} · ≈ {formatKg(r.estimated_kg)} kg
            </Text>
            <Text variant="bodySmall">
              {t('admin.driver')}: {nameOf(r.driver_id) ?? t('admin.noDriver')}
            </Text>
            {movable && picking === r.id ? (
              <View style={{ gap: space.sm }}>
                <Text variant="eyebrow">{t('admin.chooseDriver')}</Text>
                {choices.length === 0 ? <Text variant="bodySmall">{t('admin.noDrivers')}</Text> : null}
                {choices
                  .filter((d) => d.id !== r.driver_id)
                  .map((d) => (
                    <Button
                      key={d.id}
                      variant="secondary"
                      icon="directions-car"
                      label={d.full_name}
                      onPress={async () => {
                        if (await act(() => api.adminAssignRoute(r.id, d.id))) setPicking(null);
                      }}
                    />
                  ))}
                {r.driver_id ? (
                  <Button
                    variant="danger"
                    label={t('admin.unassign')}
                    onPress={async () => {
                      if (await act(() => api.adminAssignRoute(r.id, null))) setPicking(null);
                    }}
                  />
                ) : null}
                <Button variant="tertiary" label={t('common.back')} onPress={() => setPicking(null)} />
              </View>
            ) : movable ? (
              <Button
                variant="tertiary"
                icon="assignment-ind"
                label={t(r.driver_id ? 'admin.changeDriver' : 'admin.assignDriver')}
                onPress={() => setPicking(r.id)}
              />
            ) : null}
          </Card>
        );
      })}
    </>
  );
}

function Days({ rows, act }: { rows: ScheduleDay[]; act: Act }) {
  const { t } = useTranslation();
  const sorted = [...rows].sort((a, b) => a.community.localeCompare(b.community));
  const save = (d: ScheduleDay, patch: Partial<ScheduleDay>) =>
    act(async () => {
      const next = { ...d, ...patch };
      await api.adminSetRouteDay(next.community, next.weekday, next.active);
      setSchedule(await api.schedule());
    });
  return (
    <>
      <Text variant="bodySmall">{t('admin.daysBody')}</Text>
      {sorted.map((d) => (
        <Card key={d.community} style={{ gap: space.sm }}>
          <Row>
            <Text variant="title" style={{ flex: 1 }}>
              {d.community}
            </Text>
            <Switch
              value={d.active}
              onValueChange={(v) => void save(d, { active: v })}
              trackColor={{ true: colors.primaryContainer, false: colors.surfaceContainerHighest }}
              accessibilityLabel={t('admin.collects', { community: d.community })}
            />
          </Row>
          {d.active ? (
            <View style={styles.week} accessibilityRole="radiogroup">
              {[1, 2, 3, 4, 5, 6, 0].map((w) => {
                const on = w === d.weekday;
                return (
                  <Pressable
                    key={w}
                    onPress={() => (on ? undefined : void save(d, { weekday: w }))}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={weekdayName(w)}
                    style={[styles.day, on && styles.tabOn]}
                  >
                    <Text style={[styles.dayText, on && { color: colors.onPrimary }]}>{weekdayName(w).slice(0, 2)}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Text variant="bodySmall">{t('admin.notCollected')}</Text>
          )}
          {d.active ? <Text variant="bodySmall">{t('admin.collectedOn', { day: weekdayName(d.weekday) })}</Text> : null}
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tab: {
    flexBasis: '45%',
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: space.sm,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.onSurfaceVariant, textAlign: 'center' },
  week: { flexDirection: 'row', gap: 4 },
  day: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.onSurfaceVariant },
});
