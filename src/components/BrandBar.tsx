import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, space } from '@/theme';
import { InboxBell } from './InboxBell';
import { Icon, Text, type IconName } from './ui';

/**
 * Top bar on dashboard screens: the logo with the app name, then the screen title on its
 * own line so long titles are never cut off.
 */
export function BrandBar({ title, icon }: { title?: string; icon?: IconName }) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.top}>
        <Image
          source={require('../../assets/images/logo-mark.png')}
          style={styles.mark}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        <Text style={styles.name}>{t('common.appName')}</Text>
        <InboxBell />
      </View>
      {title ? (
        <View style={styles.titleRow}>
          {icon ? <Icon name={icon} size={22} color={colors.primary} /> : null}
          <Text variant="title" style={{ color: colors.primary, flexShrink: 1 }}>
            {title}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    backgroundColor: 'rgba(248,250,248,0.92)',
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mark: { width: 44, height: 36 },
  name: { fontFamily: fonts.headline, fontSize: 20, color: colors.primary, flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
