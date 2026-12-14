import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useDateLabel } from '@/components/requests';
import { Button, Card, ErrorText, Field, Header, Icon, IconTile, Loading, Row, Screen, Text, type IconName } from '@/components/ui';
import { api } from '@/lib/api';
import { DEFAULT_BAG_LIMIT, MATERIALS } from '@/lib/constants';
import { friendlyError } from '@/lib/errors';
import { isPastCutoff, upcomingRouteDates } from '@/lib/schedule';
import type { MaterialId, PickupMode } from '@/lib/types';
import { useData } from '@/lib/use-data';
import { colors, fonts, radius, space } from '@/theme';

const MODES: { id: PickupMode; icon: IconName }[] = [
  { id: 'doorstep', icon: 'door-front' },
  { id: 'in_person', icon: 'handshake' },
];

/** Change a pickup request before its cutoff: what, how much, which route day and how. */
export default function EditRequest() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const dateLabel = useDateLabel();
  const { data: request, loading } = useData(() => api.getRequest(id), [id]);

  // the form shows the saved request until the person changes a field
  const [edits, setEdits] = useState<{
    materials?: MaterialId[]; other?: string; bags?: number; date?: string; mode?: PickupMode; instructions?: string;
  }>({});
  const materials = edits.materials ?? request?.materials ?? [];
  const other = edits.other ?? request?.other_material ?? '';
  const bags = edits.bags ?? request?.bag_count ?? 1;
  const date = edits.date ?? request?.route_date ?? '';
  const mode = edits.mode ?? request?.pickup_mode ?? 'doorstep';
  const instructions = edits.instructions ?? request?.instructions ?? '';
  const setMaterials = (v: MaterialId[]) => setEdits((e) => ({ ...e, materials: v }));
  const setOther = (v: string) => setEdits((e) => ({ ...e, other: v }));
  const setBags = (v: number) => setEdits((e) => ({ ...e, bags: v }));
  const setDate = (v: string) => setEdits((e) => ({ ...e, date: v }));
  const setMode = (v: PickupMode) => setEdits((e) => ({ ...e, mode: v }));
  const setInstructions = (v: string) => setEdits((e) => ({ ...e, instructions: v }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const community = request?.community ?? null;
  const { data: closed } = useData(() => (community ? api.closedRouteDates(community) : Promise.resolve([])), [community]);
  const { data: limitData } = useData(
    async () => (community && date ? api.bagLimit(community, date) : DEFAULT_BAG_LIMIT),
    [community, date],
  );
  const limit = limitData ?? DEFAULT_BAG_LIMIT;

  if (loading && !request) return <Loading />;

  const editable =
    !!request && (request.status === 'open' || request.status === 'claimed') && !isPastCutoff(request.route_date);
  if (!request || !editable) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={t('edit.title')} />
        <Screen>
          <Card tone="high" style={{ flexDirection: 'row' }}>
            <Icon name="lock-clock" />
            <Text style={{ flex: 1 }}>{t('edit.closed')}</Text>
          </Card>
          <Button variant="secondary" label={t('common.back')} onPress={() => router.back()} />
        </Screen>
      </View>
    );
  }

  // the day already booked, plus the next route days still open
  const dates = [...new Set([request.route_date, ...upcomingRouteDates(community, 4)])]
    .filter((d) => d === request.route_date || !closed?.includes(d))
    .sort()
    .slice(0, 4);

  const toggle = (m: MaterialId) =>
    setMaterials(materials.includes(m) ? materials.filter((x) => x !== m) : [...materials, m]);
  const otherOn = materials.includes('other');
  const valid = materials.length > 0 && (!otherOn || !!other.trim()) && bags <= limit;

  async function save() {
    setError(null);
    setSaving(true);
    try {
      await api.updateRequest(request!.id, {
        materials,
        other_material: otherOn ? other.trim() : null,
        bag_count: bags,
        route_date: date,
        pickup_mode: mode,
        instructions: instructions.trim() || null,
      });
      router.back();
    } catch (e) {
      setError(friendlyError(e, t).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={t('edit.title')} />
      <Screen>
        <Text variant="eyebrow">
          {t('common.caseId')}: {request.case_code}
        </Text>
        <Text variant="display">{t('edit.headline')}</Text>
        <Text>{t('edit.body')}</Text>

        <Text variant="eyebrow">{t('edit.materials')}</Text>
        <Card tone="low" style={{ gap: space.sm }}>
          {[...MATERIALS.map((m) => ({ id: m.id as MaterialId, icon: m.icon })), { id: 'other' as MaterialId, icon: 'help-outline' as IconName }].map((m) => {
            const on = materials.includes(m.id);
            return (
              <Pressable key={m.id} onPress={() => toggle(m.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <Row style={[styles.option, on && styles.optionOn]}>
                  <Icon name={m.icon} size={20} />
                  <Text variant="label" style={{ flex: 1 }}>
                    {t(`materials.${m.id}`)}
                  </Text>
                  <Icon name={on ? 'check-box' : 'check-box-outline-blank'} color={on ? colors.primary : colors.outlineVariant} />
                </Row>
              </Pressable>
            );
          })}
          {otherOn ? (
            <Field label={t('materials.other')} value={other} onChangeText={setOther} placeholder={t('materials.otherPlaceholder')} />
          ) : null}
        </Card>

        <Text variant="eyebrow">{t('detailsStep.quantity')}</Text>
        <Card tone="low">
          <Text variant="title">{t('detailsStep.quantityLabel')}</Text>
          <Row gap={space.lg}>
            <Pressable
              onPress={() => setBags(Math.max(1, bags - 1))}
              style={[styles.stepper, { backgroundColor: colors.surfaceContainerLowest }]}
              accessibilityRole="button"
              accessibilityLabel="−"
            >
              <Icon name="remove" />
            </Pressable>
            <Text style={styles.count}>{bags}</Text>
            <Pressable
              onPress={() => setBags(Math.min(limit, bags + 1))}
              disabled={bags >= limit}
              style={[styles.stepper, { backgroundColor: colors.primary, opacity: bags >= limit ? 0.4 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel="+"
            >
              <Icon name="add" color={colors.onPrimary} />
            </Pressable>
          </Row>
          <Text variant="bodySmall">{t('detailsStep.bagLimit', { count: limit })}</Text>
          {bags > limit ? <ErrorText message={t('errors.bagLimit', { count: limit })} /> : null}
        </Card>

        <Text variant="eyebrow">{t('requestStatus.scheduled')}</Text>
        {dates.map((d) => {
          const on = d === date;
          return (
            <Pressable key={d} onPress={() => setDate(d)} accessibilityRole="radio" accessibilityState={{ checked: on }}>
              <Card tone={on ? 'secondary' : 'lowest'} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <IconTile name="event" size={44} bg={on ? colors.surfaceContainerLowest : colors.surfaceContainerLow} />
                <View style={{ flex: 1 }}>
                  <Text variant="title">{dateLabel(d)}</Text>
                  {d === request.route_date ? <Text variant="bodySmall">{t('edit.currentDay')}</Text> : null}
                </View>
                <Icon name={on ? 'radio-button-checked' : 'radio-button-unchecked'} color={on ? colors.primary : colors.outlineVariant} />
              </Card>
            </Pressable>
          );
        })}

        <Text variant="eyebrow">{t('scheduleStep.howTitle')}</Text>
        {MODES.map((m) => {
          const on = m.id === mode;
          return (
            <Pressable key={m.id} onPress={() => setMode(m.id)} accessibilityRole="radio" accessibilityState={{ checked: on }}>
              <Card tone={on ? 'secondary' : 'lowest'} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <IconTile name={m.icon} size={44} bg={on ? colors.surfaceContainerLowest : colors.surfaceContainerLow} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text variant="title">{t(`modes.${m.id}`)}</Text>
                  <Text variant="bodySmall">{t(`modes.${m.id}Desc`)}</Text>
                </View>
                <Icon name={on ? 'radio-button-checked' : 'radio-button-unchecked'} color={on ? colors.primary : colors.outlineVariant} />
              </Card>
            </Pressable>
          );
        })}

        <Card tone="low">
          <Field
            label={t('detailsStep.instructions')}
            value={instructions}
            onChangeText={setInstructions}
            placeholder={t('detailsStep.instructionsPlaceholder')}
            multiline
          />
        </Card>

        <Text variant="bodySmall">{t('edit.addressNote')}</Text>
        <ErrorText message={error} />
        <Button label={t('edit.save')} icon="check-circle" loading={saving} disabled={!valid} onPress={save} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  option: {
    paddingHorizontal: space.md,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLowest,
  },
  optionOn: { backgroundColor: colors.secondaryContainer },
  stepper: { width: 48, height: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: fonts.headline, fontSize: 28, color: colors.onSurface, minWidth: 32, textAlign: 'center' },
});
