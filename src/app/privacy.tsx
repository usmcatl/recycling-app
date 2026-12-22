import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { Button, Card, Header, Screen, Text } from '@/components/ui';
import { SUPPORT_EMAIL } from '@/lib/constants';
import { space } from '@/theme';

const SECTIONS = ['collect', 'location', 'who', 'where', 'choices', 'terms', 'adults'] as const;

/** What the app keeps about people, who sees it, and the terms for using the program. */
export default function Privacy() {
  const { t } = useTranslation();
  return (
    <View style={{ flex: 1 }}>
      <Header title={t('privacy.title')} />
      <Screen>
        <Text>{t('privacy.intro')}</Text>
        <Text variant="bodySmall">{t('privacy.updated')}</Text>
        {SECTIONS.map((s) => (
          <Card key={s} tone="low" style={{ gap: space.sm }}>
            <Text variant="title">{t(`privacy.${s}Title`)}</Text>
            <Text>{t(`privacy.${s}Body`)}</Text>
          </Card>
        ))}
        <Card tone="secondary" style={{ gap: space.sm }}>
          <Text variant="title">{t('privacy.contactTitle')}</Text>
          <Text>{SUPPORT_EMAIL ? t('privacy.contactBody') : t('privacy.contactSoon')}</Text>
          {SUPPORT_EMAIL ? (
            <Button variant="secondary" icon="mail" label={SUPPORT_EMAIL} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
          ) : null}
        </Card>
      </Screen>
    </View>
  );
}
