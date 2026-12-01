import {useEffect,useState} from "react";
import {BellRing,Check,ChevronDown} from "lucide-react";
import {supabase} from "../lib/supabase.js";

export default function OperationsPager() {

    const [pages,setPages] = useState([]);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const [expanded,setExpanded] = useState(true);

    useEffect(()=>{

        if (!supabase) return;

        let disposed = false;
        let generation = 0;
        let running = false;

        async function load() {

            if (running || disposed) return;

            running = true;
            const version = generation;

            try {

                const {data:session} =
                    await supabase.auth.getSession();

                if (!session.session) {

                    if (!disposed) setPages([]);
                    return;
                }

                const {data,error} = await supabase.rpc(
                    "td_ops_my_pages"
                );

                if (disposed || generation!==version) return;

                if (error) throw error;

                setPages(Array.isArray(data)?data:[]);
                setError("");

            } catch {

                if (!disposed && generation===version) {
                    setError("On-call inbox could not refresh.");
                }

            } finally {
                running = false;
            }
        }

        const {data:auth} =
            supabase.auth.onAuthStateChange(()=>{

                generation++;
                setPages([]);
                setError("");

                setTimeout(load,0);
            });

        void load();

        const timer = setInterval(load,30000);

        return ()=>{

            disposed = true;
            clearInterval(timer);
            auth.subscription.unsubscribe();
        };

    },[]);

    const page = pages[0];

    async function acknowledge() {

        if (!page || busy) return;

        setBusy(true);

        try {

            const {error} = await supabase.rpc(
                "td_ops_page_ack",
                {p_id:page.id}
            );

            if (error) throw error;

            setPages(previous=>previous.filter(
                item=>item.outage_id!==page.outage_id
            ));

            setError("");

        } catch(error) {

            setError(error.message);

        } finally {

            setBusy(false);
        }
    }

    if (!page) return null;

    return (

        <aside className="td-ops-pager" aria-label="On-call alerts">

            <button
                type="button"
                className="td-ops-pager-head"
                onClick={()=>setExpanded(value=>!value)}
                aria-expanded={expanded}
            >

                <BellRing size={20}/>

                <strong>On-call alert ({pages.length})</strong>

                <ChevronDown size={17}/>

            </button>

            {expanded && (

                <div className="td-ops-pager-body">

                    <strong>{page.service}</strong>

                    <p>

                        {page.stage===1

                            ? "You are the primary responder."

                            : page.stage===2

                                ? "Incident escalated to you."

                                : "Administrator escalation."}

                    </p>

                    <small>

                        Detected service failure:
                        {" "}{page.initial_state}

                    </small>

                    {error && <p role="alert">{error}</p>}

                    <button

                        type="button"

                        disabled={busy}

                        onClick={acknowledge}

                    >

                        <Check size={17}/>

                        {busy?"Acknowledging…":"Acknowledge incident"}

                    </button>

                </div>

            )}

        </aside>
    );
}
