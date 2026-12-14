import { Fragment, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ColorIndex, Label, Note } from '@/db/types';
import { COLOR_NAMES, space, type, useTheme } from '@/theme';
import { Icon, type IconName } from './Icon';
import { TagPicker } from './TagPicker';

// divider: draw a line above this action (used to set Archive and Trash apart at the bottom)
export type SheetAction = { icon: IconName; label: string; onPress: () => void; tone?: 'danger'; divider?: boolean };

type Props = {
  visible: boolean;
  note: Note;
  labels: Label[];
  colorNames: (string | null)[];
  actions: SheetAction[];
  onColor: (c: ColorIndex | null) => void;
  onToggleLabel: (id: string) => void;
  onDismiss: () => void;
};

// "2 tags · Travel, Recipes"
function tagSummary(note: Note, labels: Label[]) {
  const names = note.labels.map((id) => labels.find((l) => l.id === id)?.name).filter((n): n is string => !!n);
  if (!names.length) return 'No tags';
  return `${names.length} ${names.length === 1 ? 'tag' : 'tags'} · ${names.join(', ')}`;
}

// Bottom sheet: the everyday actions first, then the colour tag and topic tags, then archive and trash.
// Topic tags live in their own picker so the sheet fits on screen however many tags there are.
export function OptionsSheet({ visible, note, labels, colorNames, actions, onColor, onToggleLabel, onDismiss }: Props) {
  const { c, ink } = useTheme();
  const insets = useSafeAreaInsets();
  const [picker, setPicker] = useState(false);
  const split = actions.findIndex((a) => a.divider);
  const top = split < 0 ? actions : actions.slice(0, split);
  const bottom = split < 0 ? [] : actions.slice(split);

  const action = (a: SheetAction) => (
    <Pressable key={a.label} onPress={a.onPress} android_ripple={{ color: c.rule }} accessibilityRole="button" style={styles.action}>
      <Icon name={a.icon} color={a.tone === 'danger' ? c.danger : c.inkMuted} />
      <Text style={[type.body, { color: a.tone === 'danger' ? c.danger : c.ink }]}>{a.label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onDismiss} accessibilityLabel="Close options" />
      <View style={[styles.sheet, { backgroundColor: c.ground, paddingBottom: insets.bottom + space(2) }]}>
        <View style={[styles.handle, { backgroundColor: c.ruleStrong }]} />
        <ScrollView>
          {top.map(action)}

          <View style={[styles.divider, { backgroundColor: c.rule }]} />

          {/* Colour tag (pick one): one swipeable row */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colours} accessibilityLabel="Colour tag">
            {COLOR_NAMES.map((name, i) => {
              const on = note.color === i;
              return (
                <Pressable
                  key={name}
                  onPress={() => onColor(on ? null : (i as ColorIndex))}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, on ? { backgroundColor: c.primaryContainer, borderColor: c.primaryContainer } : { borderColor: c.ruleStrong }]}>
                  <View style={[styles.tagDot, { backgroundColor: ink(i as ColorIndex), borderColor: c.ruleStrong }]} />
                  <Text style={[type.label, { color: on ? c.onPrimaryContainer : c.ink }]}>{colorNames[i] ?? name}</Text>
                  {on ? <Icon name="check" size={16} color={c.onPrimaryContainer} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Topic tags (pick any): a summary row that opens the tag picker */}
          <Pressable onPress={() => setPicker(true)} android_ripple={{ color: c.rule }} accessibilityRole="button" accessibilityHint="Opens the tag list" style={styles.action}>
            <Icon name="tag-outline" color={c.inkMuted} />
            <View style={styles.tagText}>
              <Text style={[type.body, { color: c.ink }]}>Tags</Text>
              <Text style={[type.bodySmall, { color: c.inkMuted }]} numberOfLines={1}>{tagSummary(note, labels)}</Text>
            </View>
            <Icon name="chevron-right" color={c.inkMuted} />
          </Pressable>

          {bottom.map((a, i) => (
            <Fragment key={a.label}>
              {i === 0 ? <View style={[styles.divider, { backgroundColor: c.rule }]} /> : null}
              {action(a)}
            </Fragment>
          ))}
        </ScrollView>
      </View>

      <TagPicker visible={picker} labels={labels} selected={note.labels} onToggle={onToggleLabel} onDismiss={() => setPicker(false)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '85%', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: space(2) },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, marginVertical: space(2) },
  colours: { gap: space(2), paddingHorizontal: space(6), paddingVertical: space(2) },
  tagDot: { width: 14, height: 14, borderRadius: 4, borderWidth: StyleSheet.hairlineWidth },
  chip: { height: 32, borderRadius: 8, borderWidth: 1, paddingHorizontal: space(3), flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: space(1) },
  action: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space(4), paddingHorizontal: space(6) },
  tagText: { flex: 1, paddingVertical: space(1.5) },
});
