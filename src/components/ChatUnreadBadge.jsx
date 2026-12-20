
import { useDevenInbox } from "./DevenBriefing.jsx";
import "../chat-unread-polish.css";

export default function ChatUnreadBadge({ userId }) {
  const shared = useDevenInbox(userId);
  const inbox = shared?.inbox || shared;

  const rooms = Array.isArray(inbox?.rooms)
    ? inbox.rooms
    : [];

  const count = rooms.reduce((total, room) => {
    if (!room.is_member) return total;

    return total + Math.max(
      0,
      Number(room.unread) || 0
    );
  }, 0);

  if (!count) return null;

  return (
    <span
      className="td-chat-unread-badge"
      aria-label={count + " unread messages"}
      title={count + " unread messages"}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
