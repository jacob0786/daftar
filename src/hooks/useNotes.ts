import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { listLabels, listNotes, onNotesChanged, type ListFilter } from '@/db/database';
import type { Label, Note } from '@/db/types';
import { getSyncState, onSyncState, type SyncState } from '@/sync/scheduler';

// Runs `load` now and after every data change. While another screen is on top (e.g. you're typing in a
// note), it only remembers that something changed and reloads once when you come back. Screens only.
export function useRefreshOnChange(load: () => void) {
  const focused = useRef(false);
  const stale = useRef(false);

  useEffect(() => {
    load();
    return onNotesChanged(() => {
      if (focused.current) load();
      else stale.current = true;
    });
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (stale.current) {
        stale.current = false;
        load();
      }
      return () => {
        focused.current = false;
      };
    }, [load]),
  );
}

// Notes for a filter, refreshed after any local write or sync
export function useNotes(filter: ListFilter) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const key = JSON.stringify(filter);
  const newest = useRef(0); // a slow earlier search must not overwrite a newer one

  const load = useCallback(() => {
    const request = ++newest.current;
    listNotes(JSON.parse(key))
      .then((found) => {
        if (request === newest.current) setNotes(found);
      })
      .catch((e) => console.warn('[notes] could not load the list', e));
  }, [key]);

  useRefreshOnChange(load);

  return notes;
}

export function useLabels() {
  const [labels, setLabels] = useState<Label[]>([]);
  useEffect(() => {
    const load = () => listLabels().then(setLabels);
    load();
    return onNotesChanged(load);
  }, []);
  return labels;
}

export function useSyncState() {
  const [s, setS] = useState<SyncState>(getSyncState());
  useEffect(() => onSyncState(setS), []);
  return s;
}
