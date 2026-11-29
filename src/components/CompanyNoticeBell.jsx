import { NoticeSenderRole } from "./EmployeeSelect.jsx";

import { Bell } from "lucide-react";

import EmployeeAvatar from "./EmployeeAvatar.jsx";

import useNoticeReadState
  from "../lib/useNoticeReadState.js";

import "../notice-chat-visibility.css";

export default function CompanyNoticeBell({

  announcements = [],
  onOpen,
  loading = false,
  userId

}) {

  const { unreadCount, isRead } =
    useNoticeReadState(userId, announcements);

  const latest = [...announcements].sort(
    (a,b) =>
      (Date.parse(b.created_at)||0) -
      (Date.parse(a.created_at)||0)
  );

  // Prioritise unread notifications.

  const previews = [

    ...latest.filter(
      notice => !isRead(notice.id)
    ),

    ...latest.filter(
      notice => isRead(notice.id)
    )

  ].slice(0,3);

  return (

    <div className="td-company-notice-bell">

      <button
        type="button"
        className="td-company-notice-trigger"
        aria-label={
          "Notifications, " +
          unreadCount +
          " unread"
        }
        onClick={()=>onOpen?.()}
      >

        <Bell size={22} aria-hidden="true"/>

        {unreadCount>0&&(

          <span className="td-notification-badge">

            {unreadCount>99
              ?"99+"
              :unreadCount}

          </span>

        )}

      </button>

      <section
        className="td-notice-hover-preview"
        aria-hidden="true"
      >

        <header>

          <strong>Notifications</strong>

          <small>
            {unreadCount>99
              ?"99+"
              :unreadCount} unread
          </small>

        </header>

        {previews.length ? (

          previews.map(notice=>(

            <div
              key={notice.id}
              className="td-notice-hover-row"
            >

              <EmployeeAvatar
                employeeId={notice.author_id}
                name={
                  notice.author?.display_name ||
                  "Company team"
                }
                interactive={false}
              />

              <div className="td-notice-hover-copy">

                <strong>
                  {notice.title||"Company notice"}
                </strong>

                <small>
                  {notice.author?.display_name||
                    "Company team"}
                
<NoticeSenderRole notice={notice}/>
</small>

              </div>

              {!isRead(notice.id)&&(

                <i className="td-notice-unread-dot"/>

              )}

            </div>

          ))

        ):(

          <p className="td-notice-hover-empty">

            {loading
              ?"Loading notifications…"
              :"No notifications yet."}

          </p>

        )}

        <footer>

          Click the bell to view all notifications.

        </footer>

      </section>

    </div>

  );

}

