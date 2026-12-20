import {PositionText} from "./ProfileRequirements.jsx";
import {UserRound} from "lucide-react";
import {
  createContext, useContext, useEffect,
  useMemo, useRef, useState
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import EmployeeReport from "./EmployeeReport.jsx";
import EmployeeWorkGraph from "./EmployeeWorkGraph.jsx";

const ProfilesContext = createContext(null);

export function useEmployeeDirectory() {

  return useContext(ProfilesContext)?.byId;

}



function initials(name) {
  return String(name || "Employee")
    .trim().split(/\s+/).filter(Boolean)
    .slice(0, 2).map(part => part[0])
    .join("").toUpperCase();
}



/* TD_AVATAR_RECOVERY_V3 */

async function loadEmployeePhotoRows() {

  const rows = [];

  for (let offset = 0; ; offset += 1000) {

    const { data, error } = await supabase
      .from("employee_profile_photos")
      .select("employee_id,path")
      .order("employee_id")
      .range(offset, offset + 999);

    if (error) throw error;

    rows.push(...(data || []));

    if (!data || data.length < 1000) break;

  }

  return rows.filter(row =>

    typeof row.path === "string" &&

    row.path.startsWith(
      row.employee_id + "/"
    ) &&

    row.path.length <= 180

  );

}

function useEmployeePhotos(userId, ownAvatarSrc) {

  const [state, setState] = useState({
    owner: "",
    photos: {}
  });

  const retryRef = useRef(() => {});
  const refreshRef = useRef(() => {});

  useEffect(() => {

    if (!userId || !supabase) return;

    let live = true;
    let busy = false;
    let again = false;
    let debounce;
    let nextRefresh = 0;

    const records = new Map();
    const retryQueue = new Map();
    const lastAttempt = new Map();

    const URL_LIFETIME = 3600000;
    const RENEW_BEFORE = 600000;

    function publish() {

      if (!live) return;

      const photos = {};

      for (const [id, item] of records) {

        if (
          item.url &&
          item.expiresAt > Date.now()
        ) {

          photos[id] = item.url;

        }

      }

      setState(previous => {

        const oldKeys = Object.keys(previous.photos);
        const newKeys = Object.keys(photos);

        const unchanged =
          previous.owner === userId &&
          oldKeys.length === newKeys.length &&
          newKeys.every(
            id => previous.photos[id] === photos[id]
          );

        return unchanged
          ? previous
          : {
              owner: userId,
              photos
            };

      });

    }

    async function refresh() {

      if (!live) return;

      if (busy) {

        again = true;
        return;

      }

      if (!navigator.onLine) {

        nextRefresh = Date.now() + 30000;
        return;

      }

      busy = true;

      let retrySoon = false;

      try {

        const rows = await loadEmployeePhotoRows();

        if (!live) return;

        const approved = new Map(
          rows.map(row => [
            row.employee_id,
            row.path
          ])
        );

        // Remove photos only when the database
        // confirms that they were deleted or replaced.

        for (const [id, record] of records) {

          if (
            !approved.has(id) ||
            approved.get(id) !== record.path
          ) {

            records.delete(id);

          }

        }

        for (const id of retryQueue.keys()) {

          if (!approved.has(id)) {
            retryQueue.delete(id);
          }

        }

        const required = rows.filter(row => {

          const old = records.get(row.employee_id);

          const retryAt = retryQueue.get(
            row.employee_id
          );

          return (

            !old ||

            old.expiresAt - Date.now()
              < RENEW_BEFORE ||

            (
              retryAt !== undefined &&
              retryAt <= Date.now()
            )

          );

        });

        const storage = supabase.storage
          .from("employee-avatars");

        for (
          let offset = 0;
          offset < required.length;
          offset += 100
        ) {

          const batch = required.slice(
            offset,
            offset + 100
          );

          const paths = batch.map(
            row => row.path
          );

          const signed = new Map();
          const issuedAt = Date.now();

          for (const row of batch) {

            lastAttempt.set(
              row.employee_id,
              issuedAt
            );

          }

          try {

            const { data, error } =
              await storage.createSignedUrls(
                paths,
                3600
              );

            if (!error) {

              for (const item of data || []) {

                if (
                  !item.error &&
                  item.path &&
                  item.signedUrl
                ) {

                  signed.set(
                    item.path,
                    item.signedUrl
                  );

                }

              }

            }

          } catch {
            // Continue with individual recovery.
          }

          if (!live) return;

          // Recover individual missing photos
          // without affecting other employees.

          const missing = paths.filter(
            path => !signed.has(path)
          );

          for (
            let index = 0;
            index < missing.length;
            index += 5
          ) {

            await Promise.allSettled(

              missing.slice(index, index + 5)
                .map(async path => {

                  const { data, error } =
                    await storage.createSignedUrl(
                      path,
                      3600
                    );

                  if (!error && data?.signedUrl) {

                    signed.set(
                      path,
                      data.signedUrl
                    );

                  }

                })

            );

            if (!live) return;

          }

          for (const row of batch) {

            const url = signed.get(row.path);

            if (!url) {

              retrySoon = true;

              // Never overwrite a previously
              // valid avatar with an empty string.

              retryQueue.set(
                row.employee_id,
                Date.now() + 30000
              );

              continue;

            }

            records.set(row.employee_id, {

              path: row.path,
              url,
              expiresAt: issuedAt + URL_LIFETIME

            });

            retryQueue.delete(row.employee_id);

          }

        }

        publish();

      } catch (error) {

        retrySoon = true;

        console.warn(
          "Employee photos will recover automatically:",
          error.message
        );

        // Preserve all still-valid previous photos.

        publish();

      } finally {

        busy = false;

        nextRefresh = Date.now() + (
          retrySoon
            ? 30000
            : 5 * 60 * 1000
        );

        if (live && again) {

          again = false;

          scheduleRefresh();

        }

      }

    }

    function scheduleRefresh() {

      if (!live) return;

      clearTimeout(debounce);

      debounce = setTimeout(
        refresh,
        300
      );

    }

    refreshRef.current = scheduleRefresh;

    retryRef.current = (id, failedUrl) => {

      if (!live) return;

      const record = records.get(id);

      if (record && record.url !== failedUrl) {
        return;
      }

      const earliest = Math.max(
        Date.now(),
        (lastAttempt.get(id) || 0) + 30000
      );

      retryQueue.set(id, earliest);

      if (earliest <= Date.now()) {

        scheduleRefresh();

      }

    };

    refresh();

    const channel = supabase
      .channel("employee-photo-recovery-" + userId)

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "employee_profile_photos"
        },
        scheduleRefresh
      )

      .subscribe(status => {

        if (status === "SUBSCRIBED") {

          scheduleRefresh();

        }

      });

    const timer = setInterval(() => {

      if (document.hidden) return;

      const pendingRetry = Array.from(
        retryQueue.values()
      ).some(time => time <= Date.now());

      if (
        pendingRetry ||
        Date.now() >= nextRefresh
      ) {

        refresh();

      }

    }, 30000);

    function handleVisibility() {

      if (!document.hidden) {

        scheduleRefresh();

      }

    }

    window.addEventListener(
      "online",
      scheduleRefresh
    );

    window.addEventListener(
      "focus",
      scheduleRefresh
    );

    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    return () => {

      live = false;

      retryRef.current = () => {};
      refreshRef.current = () => {};

      clearInterval(timer);
      clearTimeout(debounce);

      records.clear();
      retryQueue.clear();
      lastAttempt.clear();

      window.removeEventListener(
        "online",
        scheduleRefresh
      );

      window.removeEventListener(
        "focus",
        scheduleRefresh
      );

      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );

      supabase.removeChannel(channel);

    };

  }, [userId]);

  // Refresh after the user's own photo changes,
  // without destroying everyone else's cache.

  useEffect(() => {

    if (userId && ownAvatarSrc) {

      refreshRef.current();

    }

  }, [userId, ownAvatarSrc]);

  return {

    photos:
      state.owner === userId
        ? state.photos
        : {},

    retryPhoto: (id, url) =>
      retryRef.current(id, url)

  };

}

export function EmployeeProfilesProvider({
  userId,
  role = "employee",
  employees = [],ownAvatarSrc,
  children
}) {
  const {
      photos: loadedPhotos,
      retryPhoto
    } = useEmployeePhotos(userId, ownAvatarSrc);
  const photos=ownAvatarSrc&&userId?{...loadedPhotos,[userId]:ownAvatarSrc}:loadedPhotos;
  const [selection, setSelection] = useState(null);

  const byId = useMemo(
    () => new Map(employees.map(person => [person.id, person])),
    [employees]
  );

  const person = selection?.owner === userId
    ? byId.get(selection.id)
    : null;

  const value = {
      photos,
      retryPhoto,
    byId,
    open: id => setSelection({ owner: userId, id })
  };

  return (
    <ProfilesContext.Provider value={value}>
      {children}

      {person && createPortal(
        <EmployeePhotoDialog
          key={`${userId}:${person.id}`}
          employee={person}
          src={photos[person.id] || ""}
          isAdmin={role === "admin"}
          isManager={role === "manager"}
          viewerId={userId}
          employees={employees}
          onClose={() => setSelection(null)}
        />,
        document.body
      )}
    </ProfilesContext.Provider>
  );
}

export default function EmployeeAvatar({ eager=false,
  employeeId, name, interactive = true
}) {
  const context = useContext(ProfilesContext);
  const employee = context?.byId.get(employeeId);
  const label = employee?.display_name || name || "Employee";
  const src = context?.photos[employeeId] || "";
  const [failed, setFailed] = useState("");

  const content = src && failed !== src ? (
    <img
      key={src}
      src={src}
      alt=""
      loading={eager?"eager":"lazy"}
      draggable={false}
      onError={() => {

      setFailed(src);

      context?.retryPhoto?.(
        employeeId,
        src
      );

    }}
    />
  ) : (
    <UserRound size={20} aria-hidden="true"/>
  );

  return interactive && employee ? (
    <button
      type="button"
      className="employee-avatar"
      aria-label={`View ${label}'s profile photo`}
      onClick={() => context.open(employeeId)}
    >
      {content}
    </button>
  ) : (
    <span
      className="employee-avatar"
      role="img"
      aria-label={label}
    >
      {content}
    </span>
  );
}

function EmployeePhotoDialog({
  employee, src, onClose, isAdmin, viewerId, employees,
  isManager = false
}) {

    const photoContext = useContext(ProfilesContext);

  const dialog = useRef(null);
  const [failed, setFailed] = useState("");
  const [showReport, setShowReport] = useState(false);
  const reportOpen = showReport && isAdmin;

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();

    return () => {
      if (element.open) element.close();
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) setShowReport(false);
  }, [isAdmin]);

  function backToPhoto() {
    setShowReport(false);
    window.requestAnimationFrame(() => {
      dialog.current
        ?.querySelector(".employee-report-launch")
        ?.focus();
    });
  }

  return (
    <dialog
      ref={dialog}
      className={`employee-photo-dialog${reportOpen ? " employee-report-dialog" : ""}`}
      aria-label={`${employee.display_name}'s ${reportOpen ? "employee report" : "profile photo"}`}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <header className="employee-photo-header">
        <strong>{employee.display_name}</strong>
        <button
          type="button"
          className="employee-photo-close"
          aria-label="Close employee profile"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </header>

      {reportOpen ? (
        <EmployeeReport
          employee={employee}
          viewerId={viewerId}
          employees={employees}
          onBack={backToPhoto}
        />
      ) : (
        <>
          {src && failed !== src ? (
            <img
              className="employee-photo-large"
              key={src}
              src={src}
              alt={`${employee.display_name}'s profile photo`}
              onError={() => {

      setFailed(src);

      photoContext?.retryPhoto?.(
        employee.id,
        src
      );

    }}
            />
          ) : (
            <div
              className="employee-photo-placeholder"
              role="img"
              aria-label="No profile photo available"
            >
              {initials(employee.display_name)}
            </div>
          )}

          <footer className="employee-photo-footer">
            <strong>{employee.display_name}</strong>
            <span><PositionText person={employee}/></span>

            {isAdmin && (
              <button
                type="button"
                className="employee-report-launch"
                onClick={() => setShowReport(true)}
              >
                EMPLOYEE REPORT
              </button>
            )}
          </footer>
          {isManager && (<EmployeeWorkGraph employeeId={employee.id}viewerId={viewerId}/>
   )}
        </>
      )}
    </dialog>
  );
}