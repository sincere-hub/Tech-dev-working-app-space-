import {reportBlueprintError} from "./blueprintTelemetry.js";
import {supabase} from "./supabase.js";

const recent = new Map();

export function captureOperationsError(category) {
    reportBlueprintError(category);


    if (!supabase) return;

    const now = Date.now();

    if (now - (recent.get(category) || 0) < 60000) {
        return;
    }

    recent.set(category,now);

    void (async()=>{

        try {

            const {data} = await supabase.auth.getSession();

            if (!data.session) return;

            await supabase.rpc(
                "td_ops_capture_error",
                {p_category:category}
            );

        } catch {
            // Monitoring must never crash the application.
        }

    })();
}

if (!globalThis.__tdOperationsErrorListeners) {

    globalThis.__tdOperationsErrorListeners = true;

    window.addEventListener("error",()=>{
        captureOperationsError("javascript_error");
    });

    window.addEventListener("unhandledrejection",()=>{
        captureOperationsError("unhandled_promise");
    });
}
