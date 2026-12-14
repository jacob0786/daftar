import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { recentLabelIds, saveLabel } from '@/db/database';
import type { Label } from '@/db/types';
import { space, type, useTheme } from '@/theme';
import { PromptDialog } from './Dialog';
import { Icon } from './Icon';

type Props = {
  visible: boolean;
  labels: Label[];
  selected: string[];
  onToggle: (id: string) => void;
  onDismiss: () => void;
};

// Pick a note's topic tags: search, recently used first, then everything A to Z
export function TagPicker({ visible, labels, selected, onToggle, onDismiss }: Props) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [newLabel, setNewLabel] = useState(false);

  // Recents are read once per opening, so rows don't jump around while you tick them
  useEffect(() => {
    if (!visible) return;
    setQuery('');
    recentLabelIds(5).then(setRecent).catch(() => setRecent([]));
  }, [visible]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q ? labels.filter((l) => l.name.toLowerCase().includes(q)) : labels), [labels, q]);
  const exact = q !== '' && labels.some((l) => l.name.toLowerCase() === q);
  const recentLabels = q ? [] : recent.map((id) => labels.find((l) => l.id === id)).filter((l): l is Label => !!l);
  const rest = q ? matches : labels.filter((l) => !recent.includes(l.id));

  const create = async (name: string) => {
    if (!name.trim()) return;
    const id = await saveLabel(name.trim());
    onToggle(id);
    setQuery('');
  };

  const row = (l: Label) => {
    const on = selected.includes(l.id);
    return (
      <Pressable
        key={l.id}
        onPress={() => onToggle(l.id)}
        android_ripple={{ color: c.rule }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        style={styles.row}>
        <Icon name={on ? 'checkbox-marked' : 'checkbox-blank-outline'} color={on ? c.primary : c.inkMuted} />
        <Text style={[type.body, { color: c.ink, flex: 1 }]} numberOfLines={1}>{l.name}</Text>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onDismiss} accessibilityLabel="Close tags" />
      <KeyboardAvoidingView behavior="padding" style={styles.wrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: c.ground, paddingBottom: insets.bottom + space(2) }]}>
          <View style={[styles.handle, { backgroundColor: c.ruleStrong }]} />
          <View style={styles.header}>
            <Text style={[type.titleMedium, { color: c.ink, flex: 1 }]} accessibilityRole="header">Tags</Text>
            <Pressable onPress={onDismiss} accessibilityRole="button" style={styles.done} android_ripple={{ color: c.rule }}>
              <Text style={[type.label, { color: c.primary }]}>Done</Text>
            </Pressable>
          </View>

          <View style={[styles.search, { borderColor: c.ruleStrong }]}>
            <Icon name="magnify" size={20} color={c.inkMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search tags"
              placeholderTextColor={c.inkMuted}
              selectionColor={c.primary}
              cursorColor={c.primary}
              returnKeyType="done"
              onSubmitEditing={() => { if (q && !exact) create(query); }}
              style={[type.body, styles.input, { color: c.ink }]}
              accessibilityLabel="Search tags"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}>
                <Icon name="close" size={20} color={c.inkMuted} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView keyboardShouldPersistTaps="handled">
            {!exact ? (
              <Pressable
                onPress={() => (q ? create(query) : setNewLabel(true))}
                android_ripple={{ color: c.rule }}
                accessibilityRole="button"
                style={styles.row}>
                <Icon name="plus" color={c.primary} />
                <Text style={[type.body, { color: c.primary, flex: 1 }]} numberOfLines={1}>
                  {q ? `New tag "${query.trim()}"` : 'New tag'}
                </Text>
              </Pressable>
            ) : null}

            {recentLabels.length ? (
              <>
                <Text style={[type.labelSmall, styles.heading, { color: c.inkMuted }]}>RECENT</Text>
                {recentLabels.map(row)}
                <Text style={[type.labelSmall, styles.heading, { color: c.inkMuted }]}>ALL TAGS</Text>
              </>
            ) : null}
            {rest.map(row)}
            {q && !matches.length ? (
              <Text style={[type.bodySmall, styles.empty, { color: c.inkMuted }]}>No tags match "{query.trim()}"</Text>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      <PromptDialog
        visible={newLabel}
        title="New tag"
        placeholder="e.g. Tajwid, Shopping"
        confirm="Add"
        onDismiss={() => setNewLabel(false)}
        onSubmit={async (v) => {
          setNewLabel(false);
          await create(v);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: { height: '85%', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: space(2) },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, marginVertical: space(2) },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: space(6), paddingRight: space(3) },
  done: { minHeight: 48, minWidth: 48, paddingHorizontal: space(3), justifyContent: 'center', alignItems: 'center', borderRadius: 20, overflow: 'hidden' },
  search: { flexDirection: 'row', alignItems: 'center', gap: space(2), marginHorizontal: space(4), marginVertical: space(2), paddingHorizontal: space(3), height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, paddingVertical: 0 },
  heading: { paddingHorizontal: space(6), paddingTop: space(4), paddingBottom: space(1), letterSpacing: 0.8 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space(4), paddingHorizontal: space(6) },
  empty: { paddingHorizontal: space(6), paddingVertical: space(3) },
});
