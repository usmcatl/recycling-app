import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { confirmAction } from '@/components/confirm';
import { Map, type MapPin } from '@/components/Map';
import { RequestCard, useDateLabel } from '@/components/requests';
import { RouteCard } from '@/components/RouteCard';
import { Button, Card, ErrorText, Header, Icon, Loading, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { friendlyError } from '@/lib/errors';
import { RECYCLING_CENTER } from '@/lib/constants';
import { openDirections, orderStops, weekdayName } from '@/lib/format';
import { isPastCutoff, routeWeekday, todayIso } from '@/lib/schedule';
import { useData } from '@/lib/use-data';
import { useSession } from '@/providers/session';
import { colors, radius, space } from '@/theme';

export default function RouteDetail() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, profile } = useSession();
  const { data, reload } = useData(async () => {
    const [route, stops] = await Promise.all([api.getRoute(id), api.listRouteStops(id)]);
    return { route, stops };
  }, [id]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dateLabel = useDateLabel();

  useEffect(() => api.subscribeRoutes(() => reload()), [reload]);

  if (!data) return <Loading />;
  const { route } = data;
  if (!route) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={t('route.title')} />
        <Screen>
          <Text>{t('requestStatus.notFound')}</Text>
        </Screen>
      </View>
    );
  }

  const mine = route.driver_id === userId;
  const stops = orderStops(data.stops, RECYCLING_CENTER.location);
  const pending = stops.filter((s) => s.status === 'en_route');
  // the demo and coordinators may start early, to try the driver steps while testing
  const early = api.mode === 'demo' || !!profile?.is_coordinator;
  const canStart = mine && route.status === 'claimed' && (early || route.route_date <= todayIso());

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

  const vars = { community: route.community, date: dateLabel(route.route_date), day: weekdayName(routeWeekday(route.community) ?? 0) };

  function claim(everyWeek: boolean) {
    confirmAction({
      title: t(everyWeek ? 'routes.confirmWeekly' : 'routes.confirmDay', vars),
      yes: t('routes.confirmYes'),
      no: t('common.back'),
      onYes: () =>
        run(async () => {
          await api.claimRoute(route!.id, everyWeek);
          setNotice(t(everyWeek ? 'routes.claimedWeekly' : 'routes.claimedDay', vars));
        }),
    });
  }

  function start() {
    confirmAction({
      title: t('route.startConfirm', { count: stops.length, community: route!.community }),
      message: t('route.startConfirmBody'),
      yes: t('route.start'),
      no: t('common.back'),
      onYes: () => run(() => api.startRoute(route!.id)),
    });
  }

  const pins: MapPin[] = [
    ...stops
      .filter((s) => s.lat != null && s.lng != null)
      .map((s) => ({
        id: s.id,
        kind: (s.status === 'en_route' || s.status === 'claimed' || s.status === 'open' ? 'pickup' : 'home') as MapPin['kind'],
        position: { lat: s.lat!, lng: s.lng! },
        title: s.address,
      })),
    { id: 'center', kind: 'center', position: RECYCLING_CENTER.location, title: RECYCLING_CENTER.name },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Header title={t('route.title')} />
      <Screen>
        <RouteCard route={route} />
        <ErrorText message={error} />
        {notice ? (
          <Card tone="secondary" style={{ flexDirection: 'row' }}>
            <Icon name="check-circle" />
            <Text style={{ flex: 1 }}>{notice}</Text>
          </Card>
        ) : null}

        {route.status === 'open' ? (
          <View style={{ gap: space.sm }}>
            <Button label={t('routes.takeDay')} onPress={() => claim(false)} />
            <Button variant="secondary" icon="repeat" label={t('routes.everyWeek')} onPress={() => claim(true)} />
          </View>
        ) : null}

        {!mine && route.status !== 'open' ? (
          <Card tone="low">
            <Text>{t('routes.taken')}</Text>
          </Card>
        ) : null}

        {mine && route.status === 'claimed' ? (
          <View style={{ gap: space.sm }}>
            <Button label={t('route.start')} icon="directions-car" disabled={!canStart} onPress={start} />
            {!canStart || route.route_date > todayIso() ? (
              <Text variant="bodySmall" style={{ textAlign: 'center' }}>
                {early ? t('demo.startAnyDay') : t('route.startHint')}
              </Text>
            ) : null}
            <Button
              variant="tertiary"
              label={t('route.skip')}
              onPress={() =>
                confirmAction({
                  title: t('route.skipConfirm'),
                  message: isPastCutoff(route.route_date) ? t('route.skipLate') : undefined,
                  yes: t('common.confirm'),
                  no: t('common.back'),
                  onYes: () => run(() => api.skipRoute(route.id)),
                })
              }
            />
          </View>
        ) : null}

        {stops.length > 0 ? (
          <View style={{ height: 220, borderRadius: radius.xl, overflow: 'hidden' }}>
            <Map pins={pins} onPinPress={(pinId) => pinId !== 'center' && router.push(`/case/${pinId}`)} />
          </View>
        ) : null}

        <View style={{ gap: space.md }}>
          <Text variant="eyebrow">{t('route.stops')}</Text>
          {stops.length === 0 ? (
            <Card tone="low">
              <Text>{t('route.noStops')}</Text>
            </Card>
          ) : (
            <>
              <Text variant="bodySmall">{t('route.orderHint')}</Text>
              {stops.map((s, i) => (
                <RequestCard
                  key={s.id}
                  request={s}
                  showDonor={mine}
                  trailing={`${i + 1}`}
                  onPress={() => router.push(`/case/${s.id}`)}
                />
              ))}
            </>
          )}
        </View>

        {mine && route.status === 'in_progress' ? (
          <Card tone="primary">
            <Text variant="label" style={{ color: colors.onPrimary }}>
              {RECYCLING_CENTER.name}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.onPrimaryContainer }}>
              {RECYCLING_CENTER.address}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.onPrimaryContainer }}>
              {t('route.centerHours')}
            </Text>
            <Button variant="secondary" icon="directions" label={t('route.navigateCenter')} onPress={() => openDirections(RECYCLING_CENTER.location)} />
            <Button
              variant="secondary"
              icon="eco"
              label={t('route.finish')}
              disabled={pending.length > 0}
              onPress={() => run(() => api.completeRoute(route.id))}
            />
            {pending.length > 0 ? (
              <Text variant="bodySmall" style={{ color: colors.onPrimaryContainer, textAlign: 'center' }}>
                {t('route.finishHint')}
              </Text>
            ) : null}
          </Card>
        ) : null}

        {route.status === 'completed' ? (
          <Card tone="secondary">
            <Text variant="title">{t('route.done')}</Text>
          </Card>
        ) : null}
      </Screen>
    </View>
  );
}
