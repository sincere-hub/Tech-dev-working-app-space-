
import { useState } from "react";
import { supabase } from "../lib/supabase.js";
import globe from "../assets/deven-chat-globe.svg";
import "./deven-group-chat.css";

const active = new Map();

export function hasDevenMention(text) {
  return /(^|[^\p{L}\p{N}_])@deven(?![\p{L}\p{N}_])/iu
    .test(String(text || ""));
}

export function GroupDevenAvatar() {
  return (
    <span className="td-deven-group-avatar">
      <img src={globe} alt="Deven"/>
    </span>
  );
}

export function requestGroupDeven(userId, messageId) {

  const key = userId + ":" + messageId;

  if (active.has(key)) {
    return active.get(key);
  }

  const task = (async () => {

    const { data: account } =
      await supabase.auth.getSession();

    if (account.session?.user?.id !== userId) {
      throw new Error("Your account changed.");
    }

    const { data, error } =
      await supabase.functions.invoke("deven-group", {
        body: { messageId }
      });

    if (error) {
      let detail;

      try {
        detail = await error.context?.json();
      } catch {}

      throw new Error(
        detail?.error ||
        "Deven could not respond. Please retry."
      );
    }

    if (!data?.status) {
      throw new Error("No AI response received.");
    }

    return data;

  })().finally(() => {
    active.delete(key);
  });

  active.set(key, task);

  return task;
}

export function GroupDevenRetry({
  userId,
  messageId,
  onComplete
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="td-deven-group-retry">

      <button
        type="button"
        disabled={busy}
        onClick={async () => {

          setBusy(true);
          setError("");

          try {
            await requestGroupDeven(userId, messageId);
            onComplete?.();
          } catch (failure) {
            setError(failure.message);
          } finally {
            setBusy(false);
          }

        }}
      >
        {busy ? "Waiting for Deven…" : "Get Deven's reply"}
      </button>

      {error && (
        <small role="alert">{error}</small>
      )}

    </div>
  );
}
