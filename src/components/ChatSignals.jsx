import { supabase } from "../lib/supabase.js";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useMemo,
} from "react";
import {
  Check,
  CheckCheck,
  Clock3,
  X,
} from "lucide-react";

import EmployeeAvatar from "./EmployeeAvatar.jsx";
import { messageStatus } from "../lib/companyChat.js";
import {
  useOnlineEmployees,
} from "../lib/chatPresence.js";

import "./chat-signals.css";

const Signals = createContext({
  online: new Set(),
  clockedIn: new Set(),
  blocked: new Set(),
});

export function ChatSignalsProvider({
  userId,
  rooms = [],
  children,
}) {
  const online = useOnlineEmployees(userId);

  /* TD_CLOCKED_IN_PRESENCE_V1 */

  const [clockStatus, setClockStatus] = useState({
      owner: "",
      ids: new Set()
  });

  const clockedIn = clockStatus.owner === userId
      ? clockStatus.ids
      : new Set();

  useEffect(() => {

      if (!userId) return;

      let active = true;
      let busy = false;
      let timer;

      async function refreshClockStatus() {

          if (!active || busy || document.hidden) {
              return;
          }

          if (!navigator.onLine) return;

          busy = true;

          try {

              const { data, error } = await supabase
                  .rpc("td_chat_clocked_in_employees");

              if (!active) return;

              if (error) throw error;

              setClockStatus({
                  owner: userId,
                  ids: new Set(
                      (data || []).map(
                          row => row.employee_id
                      )
                  )
              });

          } catch (error) {

              if (active) {
                  setClockStatus({
                      owner: userId,
                      ids: new Set()
                  });
              }

              console.warn(
                  "Clock-in status unavailable:",
                  error.message
              );

          } finally {
              busy = false;
          }
      }

      function clearStatus() {
          setClockStatus({
              owner: userId,
              ids: new Set()
          });
      }

      void refreshClockStatus();

      timer = window.setInterval(
          refreshClockStatus,
          10000
      );

      window.addEventListener(
          "focus",
          refreshClockStatus
      );

      window.addEventListener(
          "online",
          refreshClockStatus
      );

      window.addEventListener(
          "offline",
          clearStatus
      );

      document.addEventListener(
          "visibilitychange",
          refreshClockStatus
      );

      return () => {

          active = false;

          window.clearInterval(timer);

          window.removeEventListener(
              "focus",
              refreshClockStatus
          );

          window.removeEventListener(
              "online",
              refreshClockStatus
          );

          window.removeEventListener(
              "offline",
              clearStatus
          );

          document.removeEventListener(
              "visibilitychange",
              refreshClockStatus
          );
      };

  }, [userId]);

  const blocked = useMemo(
    () => new Set(
      rooms
        .filter(room =>
          room.kind === "direct" &&
          room.is_member &&
          room.blocked_by_other
        )
        .flatMap(room =>
          room.member_ids.filter(
            id => id !== userId
          )
        )
    ),
    [rooms, userId]
  );

  return (
    <Signals.Provider value={{ online, blocked, clockedIn }}>
      {children}
    </Signals.Provider>
  );
}

export function ChatAvatar({
  employeeId,
  size = 40,
  ...props
}) {
  const { online, blocked, clockedIn } = useContext(Signals);

  const state = blocked.has(employeeId)
    ? "blocked"
    : clockedIn.has(employeeId)
      ? "clocked-in"
    : online.has(employeeId)
      ? "online"
      : "offline";

  const label = state === "blocked"
    ? "Blocked by this person"
    : state === "clocked-in"
      ? "Clocked in"
    : state === "online"
      ? "Online"
      : "Offline";

  return (
    <span
      className="td-chat-person-avatar"
      style={{
        "--td-presence-size": `${size}px`,
      }}
    >
      <EmployeeAvatar
        {...props}
        employeeId={employeeId}
        size={size}
      />

      <span
        className={`td-chat-presence-dot is-${state}`}
        role="img"
        aria-label={label}
        title={label}
      />
    </span>
  );
}

export function ChatPreviewTicks({ message }) {
  if (!message) return null;

  const state = messageStatus(message);

  const label = {
    sending: "Sending",
    sent: "Sent",
    delivered: "Delivered",
    read: "Read",
    blocked: "Blocked — not delivered",
    failed: "Send failed",
  }[state];

  return (
    <span
      className={`td-chat-preview-ticks is-${state}`}
      role="img"
      aria-label={label}
      title={label}
    >
      {state === "blocked" ? (
        <span className="td-chat-preview-triple">
          <Check />
          <Check />
          <Check />
        </span>
      ) : state === "read" ||
        state === "delivered" ? (
        <CheckCheck />
      ) : state === "sending" ? (
        <Clock3 />
      ) : state === "failed" ? (
        <X />
      ) : (
        <Check />
      )}
    </span>
  );
}