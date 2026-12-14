import { router } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useDateLabel } from '@/components/requests';
import { Card, Header, Icon, IconTile, Loading, Row, Screen, Text, type IconName } from '@/components/ui';
import { api } from '@/lib/api';
import type { AppNotification, NotificationKind } from '@/lib/types';
import { useData } from '@/lib/use-data';
import { colors, space } from '@/theme';

const ICONS: Record<NotificationKind, IconName> = {
  driver_assigned: 'directions-car',
  driver_dropped: 'hourglass-empty',
  route_started: 'near-me',
  collected: 'check-circle',
  not_collected: 'report',
  cancelled_by_coordinator: 'cancel',
  new_stop: 'add-location-alt',
  stop_changed: 'edit-location-alt',
  stop_cancelled: 'location-off',
  route_assigned: 'assignment-ind',
  route_unassigned: 'assignment-return',
  problem_feedback: 'report',
  account_paused: 'pause-circle',
  account_resumed: 'play-circle',
};

/** Where tapping a note leads: the pickup, the route, or the coordinator's page. */
function target(n: AppNotification): string | null {
  switch (n.kind) {
    case 'driver_assigned':
    case 'driver_dropped':
    case 'route_started':
    case 'collected':
    case 'not_collected':
    case 'cancelled_by_coordinator':
      return n.request_id ? `/status/${n.request_id}` : null;
    case 'new_stop':
    case 'stop_changed':
    case 'stop_cancelled':
    case 'route_assigned':
      return n.route_id ? `/route/${n.route_id}` : null;
    case 'problem_feedback':
      return '/admin';
    default:
      return null;
  }
}

/** Updates about a person's pickups and routes, newest first. */
export default function Inbox() {
  const { t } = useTranslation();
  const dateLabel = useDateLabel();
  const { data } = useData(() => api.listNotifications());

  // opening the inbox marks everything read; this visit still shows what was new
  useEffect(() => {
    if (data?.some((n) => !n.read_at)) api.markNotificationsRead().catch(() => {});
  }, [data]);

  if (!data) return <Loading />;

  return (
    <View style={{ flex: 1 }}>
      <Header title={t('inbox.title')} />
      <Screen>
        <Text>{t('inbox.body')}</Text>
        {data.length === 0 ? (
          <Card tone="low">
            <Text>{t('inbox.empty')}</Text>
          </Card>
        ) : null}
        {data.map((n) => {
          const href = target(n);
          const unread = !n.read_at;
          const body = (
            <Card tone={unread ? 'secondary' : 'lowest'} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <IconTile name={ICONS[n.kind] ?? 'notifications'} size={40} bg={unread ? colors.surfaceContainerLowest : colors.surfaceContainerLow} />
              <View style={{ flex: 1, gap: space.xs }}>
                <Text variant="label">
                  {t(`inbox.k_${n.kind}`, {
                    case: n.data.case ?? '',
                    date: n.data.date ? dateLabel(n.data.date) : '',
                    community: n.data.community ?? '',
                    name: n.data.name ?? t('inbox.someone'),
                    defaultValue: t('inbox.k_other'),
                  })}
                </Text>
                {n.data.note ? <Text variant="bodySmall">“{n.data.note}”</Text> : null}
                <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                  <Text variant="bodySmall" style={{ color: colors.outline }}>
                    {new Date(n.created_at).toLocaleString()}
                  </Text>
                  {unread ? (
                    <Text variant="bodySmall" style={{ color: colors.primary }}>
                      {t('inbox.new')}
                    </Text>
                  ) : null}
                </Row>
              </View>
              {href ? <Icon name="chevron-right" color={colors.outline} /> : null}
            </Card>
          );
          return href ? (
            <Pressable key={n.id} onPress={() => router.push(href as never)} accessibilityRole="button">
              {body}
            </Pressable>
          ) : (
            <View key={n.id}>{body}</View>
          );
        })}
      </Screen>
    </View>
  );
}
