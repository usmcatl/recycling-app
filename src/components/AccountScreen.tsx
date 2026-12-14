import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { setLanguage } from '@/i18n';
import type { Locale } from '@/lib/types';
import { api } from '@/lib/api';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/providers/session';
import { colors, space } from '@/theme';
import { ReputationLine, useReputation } from './rating';
import { BrandBar } from './BrandBar';
import { confirmAction } from './confirm';
import { Avatar, Card, ErrorText, Icon, Row, Screen, Segmented, Text, type IconName } from './ui';

/** Account tab shared by donors and drivers. `children` renders above the menu. */
export function AccountScreen({ title, icon, children }: { title: string; icon?: IconName; children?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { profile, saveProfile, signOut } = useSession();
  const reputation = useReputation([profile?.id]);
  const [error, setError] = useState<string | null>(null);
  if (!profile) return null;

  function deleteAccount() {
    confirmAction({
      title: t('account.deleteConfirm'),
      message: t('account.deleteBody'),
      yes: t('account.deleteYes'),
      no: t('common.back'),
      onYes: async () => {
        try {
          await api.deleteMyAccount();
          await signOut();
          router.replace('/');
        } catch (e) {
          setError(friendlyError(e, t).message);
        }
      },
    });
  }

  async function changeLanguage(locale: Locale) {
    await setLanguage(locale);
    await saveProfile({ ...profile!, locale });
  }

  return (
    <View style={{ flex: 1 }}>
      <BrandBar title={title} icon={icon} />
      <Screen>
        <Row>
          <Avatar name={profile.full_name} size={64} />
          <View style={{ flex: 1 }}>
            <Text variant="headline">{profile.full_name}</Text>
            <Text variant="bodySmall">
              {[profile.community, profile.whatsapp].filter(Boolean).join(' · ')}
            </Text>
            {profile.email ? <Text variant="bodySmall">{profile.email}</Text> : null}
          </View>
        </Row>

        <Card tone="low" style={{ gap: space.sm }}>
          <Text variant="eyebrow">{t('account.yourRecord')}</Text>
          <ReputationLine reputation={reputation[profile.id]} />
        </Card>

        {children}

        <Card tone="low" style={{ gap: space.sm }}>
          <Text variant="eyebrow">{t('account.language')}</Text>
          <Segmented
            value={(i18n.language === 'en' ? 'en' : 'es') as Locale}
            onChange={changeLanguage}
            options={[
              { value: 'es', label: 'Español' },
              { value: 'en', label: 'English' },
            ]}
          />
        </Card>

        <Card tone="low" style={{ gap: 0, paddingVertical: space.sm }}>
          {profile.is_coordinator ? (
            <MenuItem icon="verified-user" label={t('admin.title')} onPress={() => router.push('/admin')} />
          ) : null}
          <MenuItem icon="edit" label={t('account.editProfile')} onPress={() => router.push({ pathname: '/profile-setup', params: { edit: '1' } })} />
          <MenuItem icon="inbox" label={t('inbox.title')} onPress={() => router.push('/inbox')} />
          <MenuItem icon="notifications" label={t('account.notifications')} onPress={() => router.push('/notifications')} />
          <MenuItem icon="help-outline" label={t('account.help')} onPress={() => router.push('/help')} />
          <MenuItem icon="gavel" label={t('account.conduct')} onPress={() => router.push('/conduct')} />
          <MenuItem icon="policy" label={t('privacy.title')} onPress={() => router.push('/privacy')} />
          <MenuItem
            icon="logout"
            label={t('account.signOut')}
            color={colors.error}
            onPress={async () => {
              await signOut();
              router.replace('/');
            }}
          />
          <MenuItem icon="delete-forever" label={t('account.deleteAccount')} color={colors.error} onPress={deleteAccount} />
        </Card>
        <ErrorText message={error} />

        <Text variant="bodySmall" style={{ textAlign: 'center' }}>
          {t('common.serviceOf')} · {t('account.version', { version: Constants.expoConfig?.version ?? '1.0.0' })}
        </Text>
      </Screen>
    </View>
  );
}

function MenuItem({ icon, label, onPress, color = colors.onSurface }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Row style={{ paddingVertical: 14 }}>
        <Icon name={icon} color={color === colors.onSurface ? colors.primary : color} />
        <Text variant="label" style={{ flex: 1, color, fontSize: 15 }}>
          {label}
        </Text>
        <Icon name="chevron-right" color={colors.outline} />
      </Row>
    </Pressable>
  );
}
