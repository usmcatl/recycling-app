import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { confirmAction } from '@/components/confirm';
import { useDateLabel } from '@/components/requests';
import { RouteCard } from '@/components/RouteCard';
import { UrgentRoutes } from '@/components/UrgentRoutes';
import { BrandBar } from '@/components/BrandBar';
import { Button, ButtonRow, Card, ErrorText, Icon, Row, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { friendlyError } from '@/lib/errors';
import { weekdayName } from '@/lib/format';
import { routeWeekday } from '@/lib/schedule';
import type { Route } from '@/lib/types';
import { useDriverRoutes } from '@/lib/use-driver-data';
import { colors, space } from '@/theme';

export default function Routes() {
  const { t } = useTranslation();
  const { mine, open, weekly, reload } = useDriverRoutes();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dateLabel = useDateLabel();

  async function run(fn: () => Promise<void>) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(friendlyError(e, t).message);
    }
  }

  // ask first, then say plainly that the route is now theirs
  function claim(r: Route, everyWeek: boolean) {
    const vars = { community: r.community, date: dateLabel(r.route_date), day: weekdayName(routeWeekday(r.community) ?? 0) };
    confirmAction({
      title: t(everyWeek ? 'routes.confirmWeekly' : 'routes.confirmDay', vars),
      yes: t('routes.confirmYes'),
      no: t('common.back'),
      onYes: () =>
        run(async () => {
          await api.claimRoute(r.id, everyWeek);
          setNotice(t(everyWeek ? 'routes.claimedWeekly' : 'routes.claimedDay', vars));
        }),
    });
  }

  return (
    <View style={{ flex: 1 }}>
      <BrandBar title={t('routes.title')} />
      <Screen>
        <Text>{t('routes.body')}</Text>
        <UrgentRoutes routes={open} />
        <ErrorText message={error} />
        {notice ? (
          <Card tone="secondary" style={{ flexDirection: 'row' }}>
            <Icon name="check-circle" />
            <Text style={{ flex: 1 }}>{notice}</Text>
          </Card>
        ) : null}

        {mine.length > 0 ? (
          <View style={{ gap: space.md }}>
            <Text variant="eyebrow">{t('routes.mine')}</Text>
            {mine.map((r) => (
              <RouteCard key={r.id} route={r} onPress={() => router.push(`/route/${r.id}`)} />
            ))}
          </View>
        ) : null}

        {weekly.length > 0 ? (
          <View style={{ gap: space.md }}>
            <Text variant="eyebrow">{t('routes.weekly')}</Text>
            <Card tone="low" style={{ gap: space.sm }}>
              {weekly.map((community) => (
                <Row key={community}>
                  <Icon name="repeat" color={colors.primary} />
                  <Text variant="label" style={{ flex: 1 }}>
                    {t('routes.weeklyItem', { community, day: weekdayName(routeWeekday(community) ?? 0) })}
                  </Text>
                  <Button
                    variant="tertiary"
                    label={t('routes.stopWeekly')}
                    onPress={() =>
                      confirmAction({
                        title: t('routes.stopWeeklyConfirm', { community }),
                        yes: t('common.confirm'),
                        no: t('common.back'),
                        onYes: () => run(() => api.endCommitment(community)),
                      })
                    }
                  />
                </Row>
              ))}
            </Card>
          </View>
        ) : null}

        <View style={{ gap: space.md }}>
          <Text variant="eyebrow">{t('routes.open')}</Text>
          {open.length === 0 ? (
            <Card tone="low">
              <Text>{t('routes.noOpen')}</Text>
            </Card>
          ) : (
            open.map((r) => (
              <RouteCard key={r.id} route={r} onPress={() => router.push(`/route/${r.id}`)}>
                <ButtonRow>
                  <Button label={t('routes.takeDay')} onPress={() => claim(r, false)} />
                  <Button
                    variant="secondary"
                    label={t('routes.everyWeek')}
                    icon="repeat"
                    onPress={() => claim(r, true)}
                  />
                </ButtonRow>
              </RouteCard>
            ))
          )}
        </View>
      </Screen>
    </View>
  );
}
