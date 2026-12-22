import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InboxBell } from '@/components/InboxBell';
import { Button, Card, DemoBanner, Icon, IconTile, Row, Stat, Text } from '@/components/ui';
import { hasRoleDetails, useOpenDashboard } from '@/components/useOpenDashboard';
import { setLanguage } from '@/i18n';
import { api } from '@/lib/api';
import { formatKg } from '@/lib/format';
import type { CommunityStats, Role } from '@/lib/types';
import { useSession } from '@/providers/session';
import { colors, fonts, radius, space } from '@/theme';

/**
 * The main screen. Signed out, it invites people to sign up as a donor or a driver. Signed in,
 * it is Home: the place every Home button returns to, to open the donor or driver dashboard.
 */
export default function Welcome() {
  const { userId, profile } = useSession();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState<CommunityStats | null>(null);
  const { open, busy } = useOpenDashboard();

  useEffect(() => {
    api.communityStats().then(setStats).catch(() => setStats(null));
  }, []);

  if (userId && !profile) return <Redirect href="/profile-setup" />;

  const start = (role: Role) => (profile ? open(role) : router.push({ pathname: '/sign-in', params: { role } }));
  const donorCta = !profile
    ? t('welcome.donorCta')
    : hasRoleDetails(profile, 'donor')
      ? t('welcome.openDonor')
      : t('welcome.setUpDonor');
  const driverCta = !profile
    ? t('welcome.driverCta')
    : hasRoleDetails(profile, 'driver')
      ? t('welcome.openDriver')
      : t('welcome.setUpDriver');
  const other = i18n.language === 'en' ? 'es' : 'en';

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <DemoBanner />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + space.md }]}>
        <Row style={{ justifyContent: 'flex-end' }}>
          {profile ? <InboxBell /> : null}
          <Pressable onPress={() => setLanguage(other)} hitSlop={10} style={styles.lang} accessibilityRole="button">
            <Text variant="label" style={{ color: colors.primary }}>
              {other === 'en' ? 'English' : 'Español'}
            </Text>
          </Pressable>
        </Row>

        <View style={{ gap: space.xs }}>
          <Image
            source={require('../../assets/images/logo.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel={t('common.appName')}
          />
          <Text variant="label" style={{ textAlign: 'center', color: colors.onSurfaceVariant }}>
            {t('common.serviceOf')}
          </Text>
        </View>

        {profile ? (
          <View style={{ gap: space.sm }}>
            <Text variant="eyebrow" style={{ textAlign: 'center' }}>
              {t('donorHome.greeting', { name: profile.full_name.split(' ')[0] })}
            </Text>
            <Text variant="display" style={{ textAlign: 'center' }}>
              {t('welcome.chooseHeadline')}
            </Text>
          </View>
        ) : (
          <Text variant="display" style={{ textAlign: 'center' }}>
            {t('welcome.headline')}
            <Text variant="display" style={{ color: colors.primary }}>
              {t('welcome.headlineAccent')}
            </Text>
          </Text>
        )}

        {profile?.paused_at ? (
          <Card tone="high" style={{ flexDirection: 'row' }}>
            <Icon name="pause-circle" color={colors.error} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="label">{t('paused.title')}</Text>
              <Text variant="bodySmall">{t('paused.body')}</Text>
            </View>
          </Card>
        ) : null}

        <LinearGradient colors={['#e3efd9', colors.secondaryContainer]} style={styles.roleCard}>
          <IconTile name="inventory-2" bg={colors.surfaceContainerLowest} />
          <Text variant="headline">{t('welcome.donorTitle')}</Text>
          <Text>{t('welcome.donorBody')}</Text>
          <Button label={donorCta} icon="arrow-forward" loading={busy} onPress={() => start('donor')} />
        </LinearGradient>

        <LinearGradient colors={['#d3f1fc', colors.tertiaryFixed]} style={styles.roleCard}>
          <IconTile name="directions-car" bg={colors.surfaceContainerLowest} color={colors.tertiary} />
          <Text variant="headline">{t('welcome.driverTitle')}</Text>
          <Text>{t('welcome.driverBody')}</Text>
          <Pressable onPress={() => start('driver')} style={styles.driverCta} accessibilityRole="button">
            <Text style={{ color: colors.onPrimary, fontFamily: fonts.bodySemi, fontSize: 16, textAlign: 'center' }}>
              {driverCta}
            </Text>
          </Pressable>
        </LinearGradient>

        {profile?.is_coordinator ? (
          <Card tone="low">
            <IconTile name="verified-user" bg={colors.surfaceContainerLowest} />
            <Text variant="headline">{t('admin.title')}</Text>
            <Text>{t('admin.homeBody')}</Text>
            <Button variant="secondary" label={t('admin.open')} icon="arrow-forward" onPress={() => router.push('/admin')} />
          </Card>
        ) : null}

        <View style={{ gap: space.md, marginTop: space.lg }}>
          <Text variant="eyebrow">{t('welcome.statsEyebrow')}</Text>
          <Text variant="headline" style={{ fontSize: 28, lineHeight: 34 }}>
            {t('welcome.statsHeadline')}
          </Text>
        </View>

        <Card tone="low">
          <Row>
            <Card style={{ flex: 1 }}>
              <Stat value={stats ? formatKg(stats.total_kg) : '—'} label={t('welcome.statKg')} />
            </Card>
            <Card style={{ flex: 1 }}>
              <Stat value={stats ? String(stats.total_pickups) : '—'} label={t('welcome.statPickups')} />
            </Card>
          </Row>
          <Row>
            <Card style={{ flex: 1 }}>
              <Stat value={stats ? String(stats.donors) : '—'} label={t('welcome.statDonors')} />
            </Card>
            <Card style={{ flex: 1 }}>
              <Stat value={stats ? String(stats.drivers) : '—'} label={t('welcome.statDrivers')} />
            </Card>
          </Row>
        </Card>

        {profile ? null : (
          <View style={{ alignItems: 'center', gap: space.md }}>
            <Text style={{ textAlign: 'center' }}>
              {t('welcome.haveAccount')}{' '}
              <Text style={styles.link} onPress={() => router.push('/sign-in')} accessibilityRole="link">
                {t('welcome.signIn')}
              </Text>
            </Text>
            <Text
              style={styles.link}
              onPress={() => router.push({ pathname: '/sign-in', params: { mode: 'create' } })}
              accessibilityRole="link"
            >
              {t('welcome.createAccount')}
            </Text>
          </View>
        )}
        <Text variant="bodySmall" style={{ textAlign: 'center' }}>
          {t('common.serviceOf')}
        </Text>
        <Text
          variant="bodySmall"
          style={[styles.link, { textAlign: 'center' }]}
          onPress={() => router.push('/privacy')}
          accessibilityRole="link"
        >
          {t('privacy.title')}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.lg },
  lang: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.surfaceContainerHigh },
  logo: { width: '100%', height: 150 },
  link: { color: colors.primary, fontFamily: fonts.bodySemi, textDecorationLine: 'underline' },
  roleCard: { borderRadius: radius.xl, padding: space.xl, gap: space.md },
  driverCta: {
    backgroundColor: colors.tertiaryContainer,
    alignItems: 'center',
    borderRadius: radius.full,
    paddingHorizontal: space.lg,
    minHeight: 52,
    justifyContent: 'center',
  },
});
