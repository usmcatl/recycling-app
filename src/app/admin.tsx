import { Redirect } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ReputationLine, useReputation } from '@/components/rating';
import { StatusChip, useDateLabel, useMaterialsLabel } from '@/components/requests';
import { Card, Chip, Header, Icon, Loading, Row, Screen, Segmented, Stat, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { FEEDBACK_QUESTIONS } from '@/lib/constants';
import { formatKg, formatPlate } from '@/lib/format';
import type { FeedbackEntry, PickupRequest, Profile } from '@/lib/types';
import { useData } from '@/lib/use-data';
import { useSession } from '@/providers/session';
import { colors, space } from '@/theme';

type Tab = 'pickups' | 'donors' | 'drivers' | 'feedback';

const isDonor = (p: Profile) => !!p.address || p.lat != null;
const isDriver = (p: Profile) => !!(p.vehicle_make && p.vehicle_plate);

/**
 * The program coordinator's view: every pickup by RC number, every donor and driver to date,
 * and all private feedback. Only coordinators can open it, and the database only gives this
 * data to coordinators.
 */
export default function Admin() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const [tab, setTab] = useState<Tab>('pickups');
  const { data } = useData(async () => {
    const [pickups, people, feedback] = await Promise.all([api.adminPickups(), api.adminPeople(), api.adminFeedback()]);
    return { pickups, people, feedback };
  });

  if (!profile?.is_coordinator) return <Redirect href="/" />;
  if (!data) return <Loading />;

  const donors = data.people.filter(isDonor);
  const drivers = data.people.filter(isDriver);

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
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pickups', label: t('admin.pickups') },
            { value: 'donors', label: t('admin.donors') },
            { value: 'drivers', label: t('admin.drivers') },
            { value: 'feedback', label: t('admin.feedback') },
          ]}
        />
        {tab === 'pickups' ? <Pickups rows={data.pickups} /> : null}
        {tab === 'donors' ? <People rows={donors} kind="donor" /> : null}
        {tab === 'drivers' ? <People rows={drivers} kind="driver" /> : null}
        {tab === 'feedback' ? <Feedback rows={data.feedback} /> : null}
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

function Pickups({ rows }: { rows: PickupRequest[] }) {
  const { t } = useTranslation();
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
              {t('requestStatus.note')}: {r.status_note}
            </Text>
          ) : null}
        </Card>
      ))}
    </>
  );
}

function People({ rows, kind }: { rows: Profile[]; kind: 'donor' | 'driver' }) {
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
