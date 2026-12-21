import { NoticeSenderRole } from "./EmployeeSelect.jsx";

import { useState } from "react";

import {
  Bell,
  ChevronDown,
  Pencil,
  Trash2,
  Check
} from "lucide-react";

import EmployeeAvatar from "./EmployeeAvatar.jsx";
import "./notification-light.css";

import useNoticeReadState
  from "../lib/useNoticeReadState.js";

function noticeDate(value) {

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-ZA",{

    month:"short",
    day:"numeric",
    year:"numeric",
    hour:"2-digit",
    minute:"2-digit"

  }).format(date);

}

function NoticeBody({

  notice,
  onEdit,
  onDelete

}) {

  const [editing,setEditing] = useState(false);
  const [busy,setBusy] = useState(false);

  async function save(event) {

    event.preventDefault();

    if (busy || !onEdit) return;

    const form = new FormData(
      event.currentTarget
    );

    setBusy(true);

    try {

      const result = await onEdit(notice,{

        title:String(
          form.get("title")||""
        ),

        body:String(
          form.get("body")||""
        )

      });

      if (result) setEditing(false);

    } finally {

      setBusy(false);

    }

  }

  if (editing) {

    return (

      <form
        className="td-notification-editor"
        onSubmit={save}
      >

        <label>

          Headline

          <input
            name="title"
            defaultValue={notice.title}
            required
            maxLength={120}
          />

        </label>

        <label>

          Message

          <textarea
            name="body"
            defaultValue={notice.body}
            required
            maxLength={2000}
            rows={6}
          />

        </label>

        <div className="td-notification-actions">

          <button
            type="submit"
            disabled={busy}
          >

            <Check size={15}/>

            {busy?"Saving…":"Save changes"}

          </button>

          <button
            type="button"
            disabled={busy}
            onClick={()=>setEditing(false)}
          >

            Cancel

          </button>

        </div>

      </form>

    );

  }

  return (

    <div className="td-notification-body">

      <p>{notice.body}</p>

      {(onEdit||onDelete)&&(

        <div className="td-notification-actions">

          {onEdit&&(

            <button
              type="button"
              onClick={()=>setEditing(true)}
            >

              <Pencil size={15}/>

              Edit

            </button>

          )}

          {onDelete&&(

            <button
              type="button"
              className="td-notification-delete"
              disabled={busy}
              onClick={async()=>{

                setBusy(true);

                try {
                  await onDelete(notice);
                } finally {
                  setBusy(false);
                }

              }}
            >

              <Trash2 size={15}/>

              Delete

            </button>

          )}

        </div>

      )}

    </div>

  );

}

export default function NotificationCenter({

  announcements = [],
  userId,
  loading = false,
  onEdit,
  onDelete

}) {

  const [opened,setOpened] = useState(null);

  const [limit,setLimit] = useState(25);

  const {

    unreadCount,
    markRead,
    isRead

  } = useNoticeReadState(

    userId,
    announcements

  );

  const ordered = [...announcements].sort(

    (a,b) =>
      (Date.parse(b.created_at)||0) -
      (Date.parse(a.created_at)||0)

  );

  function toggle(notice) {

    if (opened===notice.id) {

      setOpened(null);

      return;

    }

    // Only this notification becomes read.

    markRead([notice]);

    setOpened(notice.id);

  }

  return (

    <section
      className="td-notification-center"
      aria-labelledby="td-notifications-heading"
    >

      <header className="td-notification-heading">

        <Bell

          className="td-notification-heading-icon"

          size={25}

          aria-hidden="true"

        />

        <div>

          <h1 id="td-notifications-heading">
            Notifications
          </h1>

          <p>Company announcements and updates</p>

        </div>

        <span className="td-notification-total">

          {unreadCount} unread

        </span>

      </header>

      <div className="td-notification-section-label">

        <strong>Inbox</strong>

        <span>

          {ordered.length} {
            ordered.length===1
              ?"notification"
              :"notifications"
          }

        </span>

      </div>

      <div className="td-notification-list">

        {ordered.slice(0,limit).map(notice=>{

          const read = isRead(notice.id);

          const expanded =
            opened===notice.id;

          const contentId =
            "td-notice-content-"+notice.id;

          return (

            <article

              key={notice.id}

              className={
                "td-notification-item" +
                (!read?" is-unread":"") +
                (expanded?" is-expanded":"")
              }

            >

              <div className="td-notification-row">

                <div className="td-notification-avatar">

                  <EmployeeAvatar

                    employeeId={notice.author_id}

                    name={
                      notice.author?.display_name||
                      "Company team"
                    }

                  />

                </div>

                <button

                  type="button"

                  className="td-notification-open"

                  aria-expanded={expanded}

                  aria-controls={
                    expanded?contentId:undefined
                  }

                  onClick={()=>toggle(notice)}

                >

                  <span className="td-notification-copy">

                    <strong>
                      {notice.title||"Company notice"}
                    </strong>

                    <small>

                      {notice.author?.display_name||
                        "Company team"}

                      {" · "}

                      {noticeDate(notice.created_at)}

                    
<NoticeSenderRole notice={notice}/>
</small>

                  </span>

                  <span className="td-notification-status">

                    {!read&&(

                      <i className="td-notice-unread-dot"/>

                    )}

                    {read?"Read":"Unread"}

                  </span>

                  <ChevronDown
                    size={17}
                    className={
                      expanded?"is-rotated":""
                    }
                    aria-hidden="true"
                  />

                </button>

              </div>

              {expanded&&(

                <div id={contentId}>

                  <NoticeBody

                    notice={notice}

                    onEdit={onEdit}

                    onDelete={onDelete}

                  />

                </div>

              )}

            </article>

          );

        })}

        {!ordered.length&&(

          <div className="td-notification-empty">

            <Bell size={30}/>

            <strong>

              {loading
                ?"Loading notifications…"
                :"You're all caught up"}

            </strong>

            <p>

              New company notifications
              will appear here.

            </p>

          </div>

        )}

      </div>

      {ordered.length>limit&&(

        <button

          type="button"

          className="td-notification-more"

          onClick={()=>setLimit(
            current=>current+25
          )}

        >

          Show more notifications

          {" ("+Math.min(limit,ordered.length)+
            " of "+ordered.length+")"}

        </button>

      )}

    </section>

  );

}

