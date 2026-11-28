import {
  useCallback, useEffect, useMemo, useSyncExternalStore,
} from 'react';

const eventName = 'techdev-notices-read';
const fallback = new Map();
const project = String(
  import.meta.env?.VITE_SUPABASE_URL || 'workspace'
);

function load(key) {
  if (!key) return '[]';
  if (fallback.has(key)) return fallback.get(key);
  try {
    return localStorage.getItem(key) || '[]';
  } catch {
    return '[]';
  }
}

function decode(value) {
  try {
    const ids = JSON.parse(value);
    return new Set(
      Array.isArray(ids)
        ? ids.filter(id => typeof id === 'string')
        : []
    );
  } catch {
    return new Set();
  }
}

export default function useNoticeReadState(userId, notices, viewing) {
  const key = userId
    ? `techdev.notice-read.v1:${project}:${userId}`
    : '';

  const subscribe = useCallback(listener => {
    function changed(event) {
      if (
        event.type === 'storage' &&
        event.key !== key &&
        event.key !== null
      ) return;

      if (
        event.type === eventName &&
        event.detail !== key
      ) return;

      listener();
    }

    window.addEventListener('storage', changed);
    window.addEventListener(eventName, changed);

    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(eventName, changed);
    };
  }, [key]);

  const snapshot = useCallback(() => load(key), [key]);
  const saved = useSyncExternalStore(
    subscribe, snapshot, () => '[]'
  );
  const read = useMemo(() => decode(saved), [saved]);

  const markRead = useCallback((items = notices) => {
    if (!key) return;

    const ids = decode(load(key));
    let changed = false;

    for (const item of items) {
      const id = item?.id == null ? '' : String(item.id);
      if (id && !ids.has(id)) {
        ids.add(id);
        changed = true;
      }
    }

    if (!changed) return;

    const next = JSON.stringify([...ids]);

    try {
      localStorage.setItem(key, next);
      fallback.delete(key);
    } catch {
      fallback.set(key, next);
    }

    window.dispatchEvent(
      new CustomEvent(eventName, { detail:key })
    );
  }, [key, notices]);

  useEffect(() => {
    if (!viewing) return;

    function seen() {
      if (document.visibilityState === 'visible') markRead();
    }

    seen();
    document.addEventListener('visibilitychange', seen);

    return () => {
      document.removeEventListener('visibilitychange', seen);
    };
  }, [viewing, markRead]);

  const unreadCount = key
    ? notices.filter(
        item => item?.id != null &&
          !read.has(String(item.id))
      ).length
    : 0;

  return { unreadCount, markRead };
}
