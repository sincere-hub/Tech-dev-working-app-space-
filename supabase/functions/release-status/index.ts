import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-region",
  "Cache-Control": "no-store",
};

const reply = (status: number, body: unknown) =>
  Response.json(body, { status, headers });

const env = (key: string) => Deno.env.get(key)?.trim() || "";

class RenderError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Render HTTP ${status}`);
    this.status = status;
  }
}

const providerErrors: Record<number, string> = {
  401: "Render rejected the API key. Check TD_RENDER_API_KEY in Supabase.",
  403: "The Render API key cannot read this service or its deploys. Check its permissions and workspace.",
  404: "Render could not find this service. Check TD_RENDER_SERVICE_ID and the API key’s workspace.",
  429: "Render rate-limited the request. Wait a minute and refresh.",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const auth = req.headers.get("Authorization") || "";
  const jwt = /^Bearer (\S+)$/i.exec(auth)?.[1];
  if (!jwt) return reply(401, { error: "Sign in again." });

  try {
    const db = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user }, error } = await db.auth.getUser(jwt);
    if (error || !user) return reply(401, { error: "Sign in again." });

    const permission = await db.rpc("td_release_is_admin");
    if (permission.error) {
      return reply(503, { error: "Apply release-flags.sql before connecting Render." });
    }
    if (permission.data !== true) {
      return reply(403, { error: "Admin access required." });
    }

    /* TD_RELEASE_CONTROL_V2 */

        const body = await req.json().catch(() => null);

        if (!body || typeof body !== "object") {
            return reply(400, {error:"Invalid release request."});
        }

        const action = body.action || "inspect";

        if (!["inspect","redeploy","rollback","cancel"].includes(action)) {
            return reply(400,{error:"Unsupported release operation."});
        }

        const service = env("TD_RENDER_SERVICE_ID");
    const token = env("TD_RENDER_API_KEY");

    if (!service) {
      return reply(503, { error: "TD_RENDER_SERVICE_ID is missing from this project's Edge Function Secrets." });
    }
    if (!/^srv-[a-z0-9]+$/i.test(service)) {
      return reply(503, { error: "TD_RENDER_SERVICE_ID must be the srv-… ID, without quotes or the rest of the dashboard URL." });
    }
    if (!token) {
      return reply(503, { error: "TD_RENDER_API_KEY is missing from this project's Edge Function Secrets." });
    }

    async function render(
            suffix = "",
            method = "GET",
            payload?: Record<string,unknown>
        ) {
      const result = await fetch(`https://api.render.com/v1/services/${service}${suffix}`, {
        method,

        headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "Content-Type":"application/json"
        },

        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });

      if (!result.ok) throw new RenderError(result.status);
      const text = await result.text();
        return text ? JSON.parse(text) : null;
    }

    const [info, rows] = await Promise.all([render(), render("/deploys?limit=20")]);
    if (info.id !== service || !Array.isArray(rows)) {
      throw new Error("Unexpected Render response");
    }

    const deployments = rows.map(row => row.deploy);

        const live = deployments.find(row =>
            row.status === "live"
        );

        const terminal = new Set([
            "live",
            "deactivated",
            "build_failed",
            "update_failed",
            "pre_deploy_failed",
            "canceled"
        ]);

        const cancellable = new Set([
            "created",
            "build_in_progress",
            "pre_deploy_in_progress",
            "update_in_progress",
            "queued"
        ]);

        const active = deployments.filter(row =>
            !terminal.has(row.status)
        );

        const automaticOff =
            info.autoDeployTrigger === "off" ||
            (
                !info.autoDeployTrigger &&
                info.autoDeploy === "no"
            );

        const controlEnabled =
            env("TD_RELEASE_CONTROL_ENABLED") === "true";

        if (action !== "inspect") {

            if (!controlEnabled) {
                return reply(403,{
                    error:"Production release controls are not enabled."
                });
            }

            if (
                typeof body.deployId !== "string" ||
                !/^dep-[a-z0-9]+$/i.test(body.deployId)
            ) {
                return reply(400,{
                    error:"Invalid deployment selection."
                });
            }

            const target = deployments.find(row =>
                row.id === body.deployId
            );

            if (!target) {
                return reply(404,{
                    error:"Deployment is not in recent service history."
                });
            }

            if (action === "cancel") {

                if (!cancellable.has(target.status)) {
                    return reply(409,{
                        error:"This deployment is no longer cancellable."
                    });
                }

                await render(
                    "/deploys/"+target.id+"/cancel",
                    "POST"
                );

                return reply(200,{
                    message:"Cancellation requested."
                });
            }

            if (!automaticOff) {
                return reply(409,{
                    error:"Disable automatic deployments in Render before using controlled redeployment or rollback."
                });
            }

            if (active.length) {
                return reply(409,{
                    error:"Another deployment may be active."
                });
            }

            if (!live || body.expectedLive !== live.id) {
                return reply(409,{
                    error:"The live deployment changed. Refresh and try again."
                });
            }

            if (action === "rollback") {

                if (target.status !== "deactivated") {
                    return reply(400,{
                        error:"Select a previous successful deployment."
                    });
                }

                await render("/rollback","POST",{
                    deployId:target.id
                });

                return reply(200,{
                    message:"Rollback requested. Monitor deployment status."
                });
            }

            if (action === "redeploy") {

                if (
                    target.id !== live.id ||
                    !/^[a-f0-9]{40}$/i.test(live.commit?.id || "")
                ) {
                    return reply(400,{
                        error:"Only the currently live Git revision can be rebuilt here."
                    });
                }

                await render("/deploys","POST",{
                    commitId:live.commit.id,

                    clearCache:body.clearCache === true
                        ? "clear"
                        : "do_not_clear"
                });

                return reply(200,{
                    message:"Redeployment requested."
                });
            }
        }

        const dashboard = new URL(info.dashboardUrl);
    if (dashboard.origin !== "https://dashboard.render.com" || dashboard.username || dashboard.password) {
      throw new Error("Unexpected Render dashboard link");
    }

    return reply(200, {
      connected: true,

        controlEnabled,
        automaticOff,
        activeCount:active.length,
        liveId:live?.id || null,
        branch:info.branch || "",
        repository:info.repo || "",
      service: info.name,
      dashboardUrl: dashboard.href,
      deploys: rows.map(({ deploy: d }) => ({
        id: d.id,
        status: d.status,

        cancellable:cancellable.has(d.status),

        rollbackAvailable:
            d.status === "deactivated",
        trigger: d.trigger,
        createdAt: d.createdAt,
        commit: d.commit?.id || "",
        message: d.commit?.message?.split("\n")[0].slice(0, 160) || "",
      })),
    });
  } catch (error) {
    if (error instanceof RenderError) {
      return reply(502, {
        error: providerErrors[error.status] || `Render returned HTTP ${error.status}.`,
      });
    }
    return reply(502, { error: "Could not read Render deployments. Check the service ID and API key permissions." });
  }
});
