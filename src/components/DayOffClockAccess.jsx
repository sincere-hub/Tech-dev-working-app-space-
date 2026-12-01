
import EmployeeAvatar from "./EmployeeAvatar.jsx";
import { Users, ChevronDown, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";

export function useDayOffClockAccess(userId, activeView) {

    const [state, setState] = useState(null);

    useEffect(() => {

        if (
            !userId ||
            !["overview", "attendance"].includes(activeView)
        ) return;

        let alive = true;
        let busy = false;
        let controller;

        function unavailable(reason) {

            if (alive) {
                setState({
                    employee_id: userId,
                    allowed: false,
                    reason
                });
            }
        }

        async function refresh() {

            if (!alive || busy || document.hidden) return;

            if (!navigator.onLine) {

                unavailable(
                    "Connect to the internet to verify clock-in permission."
                );

                return;
            }

            busy = true;

            controller = new AbortController();

            const timeout = setTimeout(
                () => controller.abort(),
                12000
            );

            try {

                const { data, error } = await supabase
                    .rpc("td_clock_dayoff_status")
                    .abortSignal(controller.signal);

                if (error) throw error;

                if (data?.employee_id !== userId) {
                    throw new Error("Account mismatch.");
                }

                if (alive && navigator.onLine) {
                    setState(data);
                }

            } catch {

                unavailable(
                    "Clock-in permission could not be verified. Retrying…"
                );

            } finally {

                busy = false;
                clearTimeout(timeout);
            }
        }

        function offline() {

            controller?.abort();

            unavailable(
                "You are offline. Reconnect to clock in."
            );
        }

        refresh();

        const timer = setInterval(refresh, 15000);

        window.addEventListener("focus", refresh);
        window.addEventListener("online", refresh);
        window.addEventListener("offline", offline);

        document.addEventListener(
            "visibilitychange", refresh
        );

        return () => {

            alive = false;
            controller?.abort();

            clearInterval(timer);

            window.removeEventListener("focus", refresh);
            window.removeEventListener("online", refresh);
            window.removeEventListener("offline", offline);

            document.removeEventListener(
                "visibilitychange", refresh
            );
        };

    }, [userId, activeView]);

    return state?.employee_id === userId

        ? state

        : {
            allowed: false,
            reason: "Checking clock-in permission…"
        };
}


export function DayOffClockAdmin({
    userId,
    role,
    employees = [],
    today
}) {

    const [employee, setEmployee] = useState("");
    const [date, setDate] = useState("");
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    if (!["admin", "manager"].includes(role)) {
        return null;
    }

    const eligible = employees.filter(person =>

        person.id !== userId &&

        (
            role === "admin" ||
            person.role === "employee"
        )
    );

    async function save(allow) {

        if (busy) return;

        if (!employee || !date) {

            setMessage("Select an employee and date.");
            return;
        }

        if (allow && !reason.trim()) {

            setMessage("Provide a reason for authorization.");
            return;
        }

        setBusy(true);
        setMessage("");

        try {

            const { error } = await supabase.rpc(
                "td_set_dayoff_clock_access",
                {
                    p_employee: employee,
                    p_day: date,
                    p_allow: allow,
                    p_reason: reason.trim()
                }
            );

            if (error) throw error;

            setMessage(
                allow
                    ? "Employee clock-in authorized for " + date
                    : "Clock-in authorization removed for " + date
            );

        } catch (error) {

            setMessage(error.message);

        } finally {

            setBusy(false);
        }
    }

    return (

        <section className="td-dayoff-admin">

            <h3>Holiday & weekend clock-in</h3>

            <p>
                Authorize an employee to work on a normally
                restricted day. Permission applies only to
                the selected date.
            </p>

            <label>

                Employee

                

        <details
            className="td-employee-picker"
            onBlur={event => {
                if (!event.currentTarget.contains(
                    event.relatedTarget
                )) {
                    event.currentTarget.open = false;
                }
            }}
            onKeyDown={event => {
                if (event.key === "Escape") {
                    event.currentTarget.open = false;
                    event.currentTarget
                        .querySelector("summary")?.focus();
                }
            }}
        >

            {/* TD_EMPLOYEE_DROPDOWN_V1 */}

            <summary>

                {employee ? (
                    <EmployeeAvatar
                        employeeId={employee}
                        name={eligible.find(
                            p => p.id === employee
                        )?.display_name}
                        interactive={false}
                    />
                ) : (
                    <Users size={20}/>
                )}

                <span>
                    {eligible.find(
                        p => p.id === employee
                    )?.display_name || "Select employee"}
                </span>

                <ChevronDown size={16}/>

            </summary>

            <div className="td-employee-picker-options">

                {eligible.map(person => (

                    <button
                        type="button"
                        key={person.id}
                        aria-pressed={employee === person.id}
                        onClick={event => {

                            setEmployee(person.id);

                            const dropdown =
                                event.currentTarget.closest("details");

                            dropdown.open = false;

                            dropdown.querySelector("summary")?.focus();
                        }}
                    >

                        <EmployeeAvatar
                            employeeId={person.id}
                            name={person.display_name}
                            interactive={false}
                        />

                        <span>{person.display_name}</span>

                        {employee === person.id && (
                            <Check size={16}/>
                        )}

                    </button>

                ))}

                {!eligible.length && (
                    <p>No eligible employees</p>
                )}

            </div>

        </details>
    

            </label>

            <label>

                Working date

                <input
                    type="date"
                    min={today || undefined}
                    value={date}
                    onChange={e => setDate(e.target.value)}
                />

            </label>

            <label>

                Reason

                <input
                    value={reason}
                    maxLength={200}
                    placeholder="Reason for working on a day off"
                    onChange={e => setReason(e.target.value)}
                />

            </label>

            <div className="td-dayoff-admin-actions">

                <button
                    type="button"
                    disabled={busy}
                    onClick={() => save(true)}
                >
                    Enable clock-in
                </button>

                <button
                    type="button"
                    disabled={busy}
                    onClick={() => save(false)}
                >
                    Revoke permission
                </button>

            </div>

            {message && (
                <p role="status">{message}</p>
            )}

        </section>
    );
}
