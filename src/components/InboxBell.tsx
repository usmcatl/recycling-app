import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { api } from '@/lib/api';
import { useData } from '@/lib/use-data';
import { colors, fonts, radius } from '@/theme';
import { Icon } from './ui';

/** Bell that opens the inbox; shows how many notes are unread. */
export function InboxBell() {
  const { t } = useTranslation();
  const { data: unread } = useData(() => api.unreadNotifications().catch(() => 0));
  const count = unread ?? 0;
  return (
    <Pressable
      onPress={() => router.push('/inbox')}
      hitSlop={10}
      style={styles.bell}
      accessibilityRole="button"
      accessibilityLabel={count ? t('inbox.unread', { count }) : t('inbox.title')}
    >
      <Icon name={count ? 'notifications-active' : 'notifications-none'} />
      {count ? (
        <View style={styles.badge}>
          <RNText style={styles.badgeText}>{count > 9 ? '9+' : count}</RNText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.full,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#ffffff', fontFamily: fonts.bodySemi, fontSize: 10, lineHeight: 14 },
});
