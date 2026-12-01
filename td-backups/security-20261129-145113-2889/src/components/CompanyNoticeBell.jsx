import useNoticeReadState from '../lib/useNoticeReadState.js';
import {
  useEffect, useLayoutEffect, useRef, useState,
} from 'react';
import { Bell, Megaphone, X } from 'lucide-react';
import '../notice-chat-visibility.css';

export default function CompanyNoticeBell({
announcements = [],
onOpen,
loading = false,
userId,
noticesOpen=false
}) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState({});
  const host = useRef(null);
  const trigger = useRef(null);
  const list = Array.isArray(announcements) ? announcements : [];
const {unreadCount,markRead}=useNoticeReadState(userId,list,open||noticesOpen);


  const notices = [...list].sort(
    (a, b) =>
      (Date.parse(b.created_at) || 0) -
      (Date.parse(a.created_at) || 0)
  ).slice(0, 6);

  useLayoutEffect(() => {
    if (!open) return;

    function place() {
      const anchor = trigger.current.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 24);
      const top = Math.max(
        12,
        Math.min(anchor.bottom + 10, window.innerHeight - 160)
      );

      setPlacement({
        position: 'fixed',
        top,
        left: Math.max(
          12,
          Math.min(
            anchor.right - width,
            window.innerWidth - width - 12
          )
        ),
        right: 'auto',
        width,
        maxHeight: window.innerHeight - top - 12,
      });
    }

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);

    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function outside(event) {
      if (!host.current?.contains(event.target)) setOpen(false);
    }

    function escape(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    }

    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);

    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function select(notice) {markRead(notice?[notice]:list);
    setOpen(false);
    onOpen?.(notice?.id);
  }

  return (
    <div ref={host} className="td-company-notice-bell">
      <button
        ref={trigger}
        type="button"
        className="td-company-notice-trigger"
        aria-label="Company notices"
        aria-expanded={open}
        aria-controls="td-company-notice-list"
        onClick={()=>{if(!open)markRead();setOpen(value=>!value);}}
      >
        <Bell size={20} />

        {unreadCount>0&&<span aria-label={`${unreadCount} unread company notices`}>{unreadCount>99?'99+':unreadCount}</span>}
      </button>

      {open && (
        <section
          id="td-company-notice-list"
          className="td-company-notice-list"
          style={placement}
          aria-label="Company notices"
        >
          <header>
            <div>
              <strong>Company notices</strong>
              <small>Latest company announcements</small>
            </div>

            <button
              type="button"
              aria-label="Close company notices"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <X size={18} />
            </button>
          </header>

          <div className="td-company-notice-items">
            {notices.length ? notices.map(notice => (
              <button
                type="button"
                key={notice.id}
                onClick={() => select(notice)}
              >
                <Megaphone size={18} />
                <span>
                  <strong>
                    {notice.title || 'Company notice'}
                  </strong>
                  <small>
                    {notice.body || 'Open this company notice.'}
                  </small>
                </span>
              </button>
            )) : (
              <p role="status">
                {loading
                  ? 'Loading company notices…'
                  : 'No company notices yet.'}
              </p>
            )}
          </div>

          <footer>
            <button type="button" onClick={() => select()}>
              View all company notices
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}
