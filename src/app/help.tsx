import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { Button, Card, Header, Icon, Row, Screen, Text } from '@/components/ui';
import { RECYCLING_CENTER, SUPPORT_EMAIL } from '@/lib/constants';
import { colors, space } from '@/theme';


export default function Help() {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(0);
  const center = { centerName: RECYCLING_CENTER.name, centerAddress: RECYCLING_CENTER.address };
  const faqs = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
    q: t(`help.q${n}`),
    a: t(`help.a${n}`, center),
    // the recycling center keeps the official list of what it accepts
    linkLabel: n === 2 ? t('help.acceptedLink') : null,
  }));

  return (
    <View style={{ flex: 1 }}>
      <Header title={t('help.title')} />
      <Screen>
        <Text variant="headline">{t('help.popular')}</Text>
        <Card tone="low" style={{ gap: space.sm }}>
          {faqs.map((f, i) => (
            <Pressable key={f.q} onPress={() => setOpen(open === i ? null : i)} accessibilityRole="button">
              <Card style={{ gap: space.sm }}>
                <Row>
                  <Text variant="label" style={{ flex: 1, fontSize: 15 }}>
                    {f.q}
                  </Text>
                  <Icon name={open === i ? 'expand-less' : 'expand-more'} />
                </Row>
                {open === i ? <Text>{f.a}</Text> : null}
                {open === i && f.linkLabel ? (
                  <Button
                    variant="secondary"
                    icon="open-in-new"
                    label={f.linkLabel}
                    onPress={() => Linking.openURL(RECYCLING_CENTER.acceptedItemsUrl)}
                  />
                ) : null}
              </Card>
            </Pressable>
          ))}
        </Card>

        <Card tone="primary">
          <Text variant="headline" style={{ color: colors.onPrimary }}>
            {t('help.stillNeed')}
          </Text>
          <Text style={{ color: colors.onPrimaryContainer }}>{t('help.stillNeedBody')}</Text>
          {SUPPORT_EMAIL ? (
            <Button variant="secondary" icon="mail" label={t('help.email')} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
          ) : (
            <Text variant="bodySmall" style={{ color: colors.onPrimaryContainer }}>
              {t('help.emailSoon')}
            </Text>
          )}
        </Card>
      </Screen>
    </View>
  );
}
