/* TD_DEVEN_REPLY_IDENTITY_V1 */
import {
  useEffect,
  useRef,
  useState,
} from "react";

import { Reply, X } from "lucide-react";
import { chatCall } from "../lib/companyChat.js";
import "./chat-mobile.css";



/* TD_CHAT_KEYBOARD_STABLE_ANCHOR_V3 */

export function useChatViewport(root) {

  useEffect(() => {

    const node = root.current;

    if (!node) return;

    const vv = window.visualViewport;

    let frame = 0;
    let keyboard = false;
    let width = window.innerWidth;

    let baseline = Math.max(
      window.innerHeight,
      vv?.height || 0
    );

    let top = Math.max(
      0,
      document.querySelector(".topbar")
        ?.getBoundingClientRect().bottom || 0
    );

    function pixels(name, amount) {

      const value = Math.round(amount) + "px";

      if (node.style.getPropertyValue(name) !== value) {

        node.style.setProperty(name, value);

      }

    }

    function measure() {

      frame = 0;

      const mobile = window.matchMedia(
        "(max-width: 767px)"
      ).matches;

      if (!mobile) {

        node.style.removeProperty("--td-chat-top");
        node.style.removeProperty("--td-chat-height");

        node.classList.remove(
          "td-chat-keyboard-open"
        );

        return;

      }

      const height =
        vv?.height || window.innerHeight;

      const editing =
        node.contains(document.activeElement) &&
        document.activeElement?.matches(
          'textarea,input,[contenteditable="true"]'
        );

      if (Math.abs(width - window.innerWidth) > 40) {

        width = window.innerWidth;

        baseline = Math.max(
          height,
          window.innerHeight
        );

      }

      baseline = Math.max(
        baseline,
        height,
        window.innerHeight
      );

      const reduced = baseline - height;

      if (editing && reduced > 110) {

        keyboard = true;

      } else if (reduced < 65) {

        keyboard = false;

      }

      // Freeze the header anchor during typing.
      // Do not chase visualViewport scroll offsets.

      if (!editing && !keyboard) {

        top = Math.max(

          0,

          document.querySelector(".topbar")
            ?.getBoundingClientRect().bottom || 0

        );

      }

      const nav = document.querySelector(
        ".td-bottom-nav, .mobile-nav"
      );

      const navHeight = keyboard
        ? 0
        : nav?.getBoundingClientRect().height || 0;

      const chatHeight = Math.max(

        0,

        height - top - navHeight

      );

      pixels("--td-chat-top", top);
      pixels("--td-chat-height", chatHeight);

      node.classList.toggle(
        "td-chat-keyboard-open",
        keyboard
      );

    }

    function schedule() {

      if (!frame) {

        frame = requestAnimationFrame(measure);

      }

    }

    window.addEventListener(
      "resize",
      schedule
    );

    vv?.addEventListener(
      "resize",
      schedule
    );

    node.addEventListener(
      "focusin",
      schedule
    );

    node.addEventListener(
      "focusout",
      schedule
    );

    schedule();

    return () => {

      cancelAnimationFrame(frame);

      window.removeEventListener(
        "resize",
        schedule
      );

      vv?.removeEventListener(
        "resize",
        schedule
      );

      node.removeEventListener(
        "focusin",
        schedule
      );

      node.removeEventListener(
        "focusout",
        schedule
      );

      node.style.removeProperty("--td-chat-top");
      node.style.removeProperty("--td-chat-height");

      node.classList.remove("td-chat-keyboard-open");

    };

  }, [root]);

}

export function replyPreview(message) {
  return {
    reply_to: message.id,
    reply_sender: message.deven_request_id
      ? "techdev-deven-assistant"
      : message.sender_id,
    reply_body:
      message.kind === "voice"
        ? "Voice note"
        : String(message.body || "").slice(0, 180),
    reply_deleted: false,
  };
}

export function useReplyContext(
  userId,
  roomId,
  rows,
  revision,
) {
  const ids = [...new Set(
    rows
      .filter(row => !row.local && row.id)
      .map(row => row.id),
  )].sort().join(",");

  // Keep existing quotes during a refresh.
  const scope = JSON.stringify([userId, roomId]);

  const [state, setState] = useState({
    scope: "",
    rows: [],
    error: "",
  });

  useEffect(() => {
    if (!userId || !roomId || !ids) return;

    let alive = true;

    chatCall(userId, "td_chat_reply_context_v2", {
      p_room: roomId,
      p_messages: ids.split(","),
    })
      .then(data => {
        if (!Array.isArray(data)) {
          throw new Error(
            "Reply previews could not load.",
          );
        }

        if (alive) {
          setState({
            scope,
            rows: data,
            error: "",
          });
        }
      })
      .catch(failure => {
        if (!alive) return;

        setState(previous => ({
          scope,
          rows:
            previous.scope === scope
              ? previous.rows
              : [],
          error:
            failure.message ||
            "Reply previews could not load.",
        }));
      });

    return () => {
      alive = false;
    };
  }, [userId, roomId, ids, revision, scope]);

  const visibleIds = new Set(
    ids ? ids.split(",") : [],
  );

  return {
    loading: Boolean(ids && state.scope !== scope),
    byId: new Map(
      state.scope === scope
        ? state.rows
            .filter(row =>
              visibleIds.has(row.message_id),
            )
            .map(row => [
              row.message_id,
              row,
            ])
        : [],
    ),

    error:
      ids && state.scope === scope
        ? state.error
        : "",
  };
}

export function ReplyQuote({
  quote,
  people,
  userId,
}) {
  if (!quote) return null;

  const author = quote.reply_deleted
    ? "Original message"
    : quote.reply_sender === "techdev-deven-assistant"
      ? "Deven"
      : quote.reply_sender === userId
      ? "You"
      : people.get(quote.reply_sender)
          ?.display_name || "Former employee";

  return (
    <div
      className="td-reply-quote"
      aria-label="Replying to a message"
    >
      <strong>{author}</strong>
      <span>{quote.reply_body}</span>
    </div>
  );
}

export function ReplyComposer({
  message,
  people,
  userId,
  onCancel,
}) {
  if (!message) return null;

  return (
    <div className="td-reply-composer">
      <Reply size={18} aria-hidden="true" />

      <ReplyQuote
        quote={replyPreview(message)}
        people={people}
        userId={userId}
      />

      <button
        type="button"
        aria-label="Cancel reply"
        onClick={onCancel}
      >
        <X size={19} />
      </button>
    </div>
  );
}

export function SwipeReply({
  onReply,
  children,
  className = "",
  ...props
}) {
  const gesture = useRef(null);

  function reset(node) {
    gesture.current = null;

    node.style.setProperty(
      "--td-reply-drag",
      "0px",
    );

    node.classList.remove("is-swiping");
  }

  return (
    <article
      {...props}
      className={`${className} td-swipe-message`}
      onPointerDown={event => {
        if (
          !onReply ||
          !event.isPrimary ||
          event.pointerType === "mouse" ||
          event.target.closest(
            "button,a,input,textarea,audio,video,summary",
          ) ||
          window.getSelection()?.toString()
        ) {
          return;
        }

        gesture.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          dx: 0,
          axis: "",
        };
      }}
      onPointerMove={event => {
        const move = gesture.current;

        if (
          !move ||
          move.id !== event.pointerId
        ) {
          return;
        }

        const dx = event.clientX - move.x;
        const dy = event.clientY - move.y;

        if (
          !move.axis &&
          Math.abs(dy) > 12 &&
          Math.abs(dy) >= Math.abs(dx)
        ) {
          reset(event.currentTarget);
          return;
        }

        if (
          !move.axis &&
          dx > 12 &&
          dx > Math.abs(dy) * 1.5
        ) {
          move.axis = "x";

          event.currentTarget.setPointerCapture(
            event.pointerId,
          );
        }

        if (move.axis !== "x") return;

        move.dx = Math.max(
          0,
          Math.min(dx, 72),
        );

        event.currentTarget.classList.add(
          "is-swiping",
        );

        event.currentTarget.style.setProperty(
          "--td-reply-drag",
          `${move.dx}px`,
        );

        if (event.cancelable) {
          event.preventDefault();
        }
      }}
      onPointerUp={event => {
        const move = gesture.current;

        if (
          !move ||
          move.id !== event.pointerId
        ) {
          return;
        }

        const ready =
          move.axis === "x" &&
          move.dx >= 56;

        reset(event.currentTarget);

        if (ready) onReply?.();
      }}
      onPointerCancel={event =>
        reset(event.currentTarget)
      }
      onLostPointerCapture={event =>
        reset(event.currentTarget)
      }
    >
      {onReply && (
        <span
          className="td-swipe-cue"
          aria-hidden="true"
        >
          <Reply size={20} />
        </span>
      )}

      {children}
    </article>
  );
}