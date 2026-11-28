import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius } from '@/theme';
import { Icon, type IconName } from './ui';

/**
 * Glass bottom bar with a filled pill on the active tab, as in the mockup. The first item is
 * always Home, which goes back to the main screen where you choose donor or driver.
 */
export function TabBar({ state, descriptors, navigation, icons }: BottomTabBarProps & { icons: Record<string, IconName> }) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const Container = Platform.OS === 'ios' ? BlurView : View;
  return (
    <Container
      intensity={40}
      tint="light"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }, Platform.OS !== 'ios' && styles.opaque]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.home')}
        onPress={() => router.dismissTo('/')}
        style={styles.item}
      >
        <Icon name="home" size={22} color={colors.onSurfaceVariant} />
        <Text style={[styles.label, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
          {t('common.home')}
        </Text>
      </Pressable>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const { options } = descriptors[route.key];
        if ((options as { href?: unknown }).href === null) return null;
        const label = typeof options.title === 'string' ? options.title : route.name;
        const color = focused ? colors.onPrimary : colors.onSurfaceVariant;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
            }}
            style={[styles.item, focused && styles.itemActive]}
          >
            <Icon name={icons[route.name] ?? 'circle'} size={22} color={color} />
            <Text style={[styles.label, { color }]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </Container>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 10,
    paddingHorizontal: 4,
    gap: 2,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
  },
  opaque: { backgroundColor: 'rgba(242,244,243,0.97)' },
  // five equal slots; labels are sized so the longest (Spanish "CONDUCTOR") fits a 320px phone
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minWidth: 0,
    paddingVertical: 8,
    paddingHorizontal: 0,
    borderRadius: radius.full,
  },
  itemActive: { backgroundColor: colors.primaryContainer },
  label: { fontFamily: fonts.bodySemi, fontSize: 9, letterSpacing: 0, textTransform: 'uppercase' },
});
