import { useEffect, useState, useRef } from "react";
import {
  AudioLines,
  UserRoundPlus,
  UserRoundMinus,
  LoaderCircle,
} from "lucide-react";

import { supabase } from "../lib/supabase.js";
import "./DevenCallControls.css";

export default function DevenCallControls({
  callId,
  userId,
  active
}) {
  const [state,setState] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const version = useRef(0);

  useEffect(() => {

    if (!active || !callId || !userId) return;

    let live = true;
    let loading = false;

    async function refresh() {

      if (loading) return;
      loading = true;

      const current = version.current;

      try {
        const {data,error} = await supabase.rpc(
          "td_deven_call_action_v1",
          {
            p_call:callId,
            p_action:"status",
            p_epoch:null
          }
        );

        if (error) throw error;

        if (live && current === version.current) {
          setState(data);
        }

      } catch {
        // An interrupted status request must not end the human call.
      } finally {
        loading = false;
      }
    }

    refresh();

    const timer = setInterval(refresh,2000);

    return () => {
      live = false;
      clearInterval(timer);
    };

  },[active,callId,userId]);

  async function action(command) {

    if (busy) return;

    if (
      ["request","agree"].includes(command) &&
      !window.confirm(
        "Allow Deven to join this call? " +
        "Live microphone audio will be processed by OpenAI. " +
        "Everyone must approve before Deven can listen. " +
        "You can remove Deven at any time."
      )
    ) return;

    version.current++;
    setBusy(true);
    setError("");

    try {

      const {data,error} = await supabase.rpc(
        "td_deven_call_action_v1",
        {
          p_call:callId,
          p_action:command,
          p_epoch:state?.epoch || null
        }
      );

      if (error) throw error;

      version.current++;
      setState(data);

    } catch (e) {
      setError(e.message || "Unable to invite Deven.");
    } finally {
      setBusy(false);
    }
  }

  if (!active) return null;

  const phase = state?.phase || "off";

  return (
    <div className="td-deven-call-control">

      <div className="td-deven-call-icon">
        <AudioLines size={21}/>
      </div>

      <div className="td-deven-call-info">

        <strong>Deven</strong>

        <small>
          {phase === "pending"
            ? `${state.approvals} of ${state.total} approved`
            : phase === "ready"
            ? "Waiting for Deven's worker"
            : phase === "claimed"
            ? "Connecting…"
            : phase === "active"
            ? "In the call"
            : "AI call assistant"}
        </small>

        {error && (
          <small role="alert"
            className="td-deven-call-error">
            {error}
          </small>
        )}

      </div>

      <div className="td-deven-call-actions">

        {busy ? (
          <LoaderCircle className="td-deven-call-loading"/>
        ) : (
          <>
            {["off","stopped"].includes(phase) && (
              <button onClick={() => action("request")}>
                <UserRoundPlus size={16}/>
                Invite Deven
              </button>
            )}

            {phase === "pending" && !state.approved && (
              <>
                <button onClick={() => action("agree")}>
                  Allow
                </button>
                <button onClick={() => action("decline")}>
                  Decline
                </button>
              </>
            )}

            {(
              ["ready","claimed","active"].includes(phase) ||
              (phase === "pending" && state.approved)
            ) && (
              <button
                className="td-deven-remove"
                onClick={() => action("stop")}
              >
                <UserRoundMinus size={16}/>
                Remove Deven
              </button>
            )}
          </>
        )}

      </div>
    </div>
  );
}
