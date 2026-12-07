import {
  useEffect,
  useCallback,
  useSyncExternalStore
} from "react";

import { supabase } from "./supabase.js";

const stores = new Map();
const project = String(
  import.meta.env?.VITE_SUPABASE_URL || "workspace"
);

const empty = {
  read: new Set(),
  ready: false
};

function localRead(key) {
  try {
    const value = JSON.parse(
      localStorage.getItem(key) || "[]"
    );

    return Array.isArray(value)
      ? value.filter(id => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function publish(store, ids, ready) {
  const read = new Set([
    ...store.snapshot.read,
    ...ids
  ]);

  store.snapshot = { read, ready };

  try {
    localStorage.setItem(
      store.key,
      JSON.stringify([...new Set([
        ...localRead(store.key),
        ...read
      ])])
    );
  } catch {}

  store.listeners.forEach(fn => fn());
}

function getStore(userId) {
  const key =
    `techdev.notice-read.v1:${project}:${userId}`;

  if (!stores.has(key)) {
    stores.set(key, {
      key,
      userId,
      snapshot: {
        read: new Set(localRead(key)),
        ready: false
      },
      listeners: new Set(),
      known: new Set(),
      syncing: false,
      pending: false
    });
  }

  return stores.get(key);
}

async function sync(store) {
  if (!supabase || !navigator.onLine) return;

  if (store.syncing) {
    store.pending = true;
    return;
  }

  store.syncing = true;

  try {
    const remote = new Set();

    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase
        .from("td_notice_reads")
        .select("announcement_id")
        .eq("employee_id", store.userId)
        .order("announcement_id")
        .range(offset, offset + 499);

      if (error) throw error;

      for (const row of data || []) {
        remote.add(row.announcement_id);
      }

      if (!data || data.length < 500) break;
    }

    // Preserve previously opened notifications.
    publish(store, [
      ...localRead(store.key),
      ...remote
    ], true);

    const missing = [...store.snapshot.read]
      .filter(id =>
        store.known.has(id) &&
        !remote.has(id)
      );

    for (let i = 0; i < missing.length; i += 100) {
      const rows = missing
        .slice(i, i + 100)
        .map(id => ({
          employee_id: store.userId,
          announcement_id: id
        }));

      const { error } = await supabase
        .from("td_notice_reads")
        .upsert(rows, {
          onConflict: "employee_id,announcement_id",
          ignoreDuplicates: true
        });

      if (error) throw error;
    }

  } catch (error) {
    console.warn(
      "Notification read sync:",
      error.message
    );
  } finally {
    store.syncing = false;

    if (store.pending) {
      store.pending = false;
      void sync(store);
    }
  }
}

export default function useNoticeReadState(
  userId,
  notices = []
) {
  const store = userId
    ? getStore(userId)
    : null;

  const subscribe = useCallback(listener => {
    if (!store) return () => {};

    store.listeners.add(listener);

    return () => {
      store.listeners.delete(listener);

      if (!store.listeners.size) {
        store.snapshot = {
          ...store.snapshot,
          ready: false
        };
      }
    };
  }, [store]);

  const snapshot = useCallback(
    () => store?.snapshot || empty,
    [store]
  );

  const state = useSyncExternalStore(
    subscribe,
    snapshot,
    () => empty
  );

  const noticeIds = JSON.stringify(
    notices
      .filter(item => item?.id != null)
      .map(item => String(item.id))
      .sort()
  );

  useEffect(() => {
    if (!store) return;

    for (const id of JSON.parse(noticeIds)) {
      store.known.add(id);
    }

    const refresh = () => {
      if (!document.hidden) void sync(store);
    };

    const storageChanged = event => {
      if (event.key !== store.key) return;

      publish(
        store,
        localRead(store.key),
        store.snapshot.ready
      );

      refresh();
    };

    refresh();

    const timer = window.setInterval(
      refresh, 15000
    );

    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("storage", storageChanged);

    document.addEventListener(
      "visibilitychange", refresh
    );

    return () => {
      clearInterval(timer);

      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("storage", storageChanged);

      document.removeEventListener(
        "visibilitychange", refresh
      );
    };
  }, [store, noticeIds]);

  const markRead = useCallback((items = []) => {
    if (!store) return;

    const ids = items
      .filter(item => item?.id != null)
      .map(item => String(item.id));

    for (const id of ids) store.known.add(id);

    publish(
      store,
      ids,
      store.snapshot.ready
    );

    void sync(store);
  }, [store]);

  return {
    ready: state.ready,

    unreadCount: state.ready
      ? notices.filter(item =>
          item?.id != null &&
          !state.read.has(String(item.id))
        ).length
      : 0,

    markRead,

    isRead: id => state.read.has(String(id))
  };
}
