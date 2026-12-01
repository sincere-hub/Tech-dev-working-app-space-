
export function renderAdapter(key, owner) {

    if (!key || key.length > 4096) {
        throw Error("Enter your personal Render API key.");
    }

    if (!/^(tea|usr)-[a-zA-Z0-9]+$/.test(owner)) {
        throw Error("Enter a valid Render workspace ID.");
    }

    async function request(path, method = "GET", body, missing = false) {

        const response = await fetch(
            "https://api.render.com/v1" + path,
            {
                method,
                headers: {
                    Authorization: "Bearer " + key,
                    "Content-Type": "application/json"
                },
                body: body ? JSON.stringify(body) : undefined,
                redirect: "error",
                signal: AbortSignal.timeout(20000)
            }
        );

        if (missing && response.status === 404) return null;

        if (!response.ok) {
            throw Error(
                "Render returned HTTP " + response.status +
                ". Check your personal provider connection."
            );
        }

        const text = await response.text();

        return text ? JSON.parse(text) : null;
    }

    async function test() {

        const result = await request(
            "/owners/" + encodeURIComponent(owner)
        );

        const workspace = result.owner || result;

        if (workspace.id !== owner) {
            throw Error("Workspace access could not be verified.");
        }

        return {
            ok: true,
            name: workspace.name || owner
        };
    }

    function resourceName(row) {
        return "td-personal-" + row.id;
    }

    async function find(row) {

        let service;

        if (row.external_id) {

            if (!/^srv-[a-zA-Z0-9]+$/.test(row.external_id)) {
                throw Error("Invalid service identifier.");
            }

            service = await request(
                "/services/" + encodeURIComponent(row.external_id),
                "GET",
                undefined,
                true
            );

        } else {

            const results = await request(
                "/services?ownerId=" +
                encodeURIComponent(owner) +
                "&name=" +
                encodeURIComponent(resourceName(row)) +
                "&limit=100"
            );

            if (!Array.isArray(results)) {
                throw Error("Unexpected Render response.");
            }

            service = results.map(item => item.service)
                .find(item =>
                    item?.name === resourceName(row) &&
                    item.ownerId === owner
                );
        }

        if (
            service &&
            (
                service.ownerId !== owner ||
                service.name !== resourceName(row)
            )
        ) {
            throw Error("Environment ownership verification failed.");
        }

        return service || null;
    }

    async function create(row) {

        const existing = await find(row);

        if (existing) return existing;

        const b = row.blueprint;

        const payload = {

            name: resourceName(row),
            ownerId: owner,

            repo: row.repository,
            branch: row.branch,
            rootDir: b.root || "",

            // CI/CD remains outside the IDP.
            autoDeployTrigger: "off"

        };

        if (b.runtime === "static") {

            payload.type = "static_site";

            payload.serviceDetails = {
                buildCommand: b.build,
                publishPath: b.publish
            };

        } else if (b.runtime === "node") {

            payload.type = "web_service";

            payload.serviceDetails = {

                runtime: "node",

                // Avoid automatically selecting paid compute.
                plan: "free",

                region: "oregon",

                envSpecificDetails: {
                    buildCommand: b.build,
                    startCommand: b.start
                }
            };

        } else {

            throw Error("Unsupported project runtime.");
        }

        const result = await request(
            "/services", "POST", payload
        );

        if (!result?.service?.id) {
            throw Error(
                "Provider creation could not be confirmed. " +
                "Refresh the environment status before retrying."
            );
        }

        return result.service;
    }

    async function status(row) {

        const service = await find(row);

        if (!service) {
            return {
                status: "unknown",
                url: null
            };
        }

        const deployments = await request(
            "/services/" +
            encodeURIComponent(service.id) +
            "/deploys?limit=1"
        );

        const phase = deployments?.[0]?.deploy?.status;

        const failed = [
            "build_failed",
            "update_failed",
            "pre_deploy_failed",
            "canceled",
            "deactivated"
        ].includes(phase);

        const candidate =
            service.serviceDetails?.url || service.url;

        let url = null;

        try {
            const parsed = new URL(candidate);

            if (
                parsed.protocol === "https:" &&
                !parsed.username &&
                !parsed.password
            ) url = parsed.href;

        } catch {}

        return {

            external_id: service.id,

            status: phase === "live" && url
                ? "ready"
                : failed
                    ? "failed"
                    : "building",

            url
        };
    }

    async function remove(row) {

        const service = await find(row);

        if (!service) {
            throw Error(
                "Resource not found. Verify its status in Render."
            );
        }

        await request(
            "/services/" + encodeURIComponent(service.id),
            "DELETE"
        );

        return {
            status: "deleted",
            url: null
        };
    }

    /* TD_RENDER_CATALOG_V2 */

    async function catalog() {

        const services = [];
        const seen = new Set();

        let cursor = "";

        for (let page = 0; page < 20; page++) {

            const query = new URLSearchParams({
                ownerId: owner,
                limit: "100"
            });

            if (cursor) query.set("cursor", cursor);

            const rows = await request(
                "/services?" + query.toString()
            );

            if (!Array.isArray(rows)) {
                throw Error("Unexpected provider catalog response.");
            }

            if (!rows.length) return services;

            for (const item of rows) {

                const service = item.service;

                if (!service || service.ownerId !== owner) {
                    continue;
                }

                services.push({
                    id: service.id,
                    name: service.name,
                    repository: service.repo,
                    branch: service.branch,
                    type: service.type,
                    suspended: service.suspended
                });
            }

            const next = rows.at(-1)?.cursor;

            if (!next) return services;

            if (seen.has(next)) {
                throw Error("Provider pagination failed.");
            }

            seen.add(next);
            cursor = next;
        }

        throw Error("Provider catalog exceeded pagination limit.");
    }

    async function deploy(row) {

        const service = await find(row);

        if (!service) {
            throw Error("Environment could not be found.");
        }

        if (service.suspended === "suspended") {
            throw Error("This service is suspended.");
        }

        const previous = await request(
            "/services/" +
            encodeURIComponent(service.id) +
            "/deploys?limit=1"
        );

        const phase = previous?.[0]?.deploy?.status;

        if (phase && ![
            "live",
            "build_failed",
            "update_failed",
            "pre_deploy_failed",
            "canceled",
            "deactivated"
        ].includes(phase)) {
            throw Error(
                "A deployment may already be running. Refresh its status."
            );
        }

        await request(
            "/services/" +
            encodeURIComponent(service.id) +
            "/deploys",

            "POST",

            {
                clearCache: "do_not_clear"
            }
        );

        return {
            status: "building",
            external_id: service.id,
            last_error: null
        };
    }

    async function history(row) {

        const service = await find(row);

        if (!service) {
            throw Error("Environment could not be found.");
        }

        const rows = await request(
            "/services/" +
            encodeURIComponent(service.id) +
            "/deploys?limit=20"
        );

        return rows.map(item => {

            const deploy = item.deploy;

            return {
                id: deploy.id,
                status: deploy.status,
                created_at: deploy.createdAt,
                finished_at: deploy.finishedAt,
                commit: deploy.commit?.id || null
            };
        });
    }

    return {
        test, create, status, remove,
        catalog, deploy, history
    };
}



/* TD_RENDER_DISCOVERY_V1 */

export async function discoverRenderWorkspaces(key) {

    if (!key || key.length > 4096) {
        throw Error("Enter a valid Render API key.");
    }

    const workspaces = new Map();
    const seenCursors = new Set();

    let cursor = "";

    for (let page = 0; page < 20; page++) {

        const url = new URL(
            "https://api.render.com/v1/owners"
        );

        url.searchParams.set("limit", "100");

        if (cursor) {
            url.searchParams.set("cursor", cursor);
        }

        const response = await fetch(url, {

            method: "GET",

            headers: {
                Authorization: "Bearer " + key,
                Accept: "application/json"
            },

            redirect: "error",

            signal: AbortSignal.timeout(15000)

        });

        if (response.status === 401) {
            throw Error(
                "Invalid or expired Render API key."
            );
        }

        if (response.status === 403) {
            throw Error(
                "This API key cannot access workspace information."
            );
        }

        if (response.status === 429) {
            throw Error(
                "Render rate limit reached. Try again shortly."
            );
        }

        if (!response.ok) {
            throw Error(
                "Render workspace discovery failed (HTTP " +
                response.status + ")."
            );
        }

        const results = await response.json();

        if (!Array.isArray(results)) {
            throw Error(
                "Unexpected workspace response from Render."
            );
        }

        if (!results.length) {
            return Array.from(workspaces.values());
        }

        for (const item of results) {

            const owner = item.owner;

            if (!owner?.id || !owner?.name) continue;

            if (!/^tea-[a-zA-Z0-9]+$/.test(owner.id)) {
                continue;
            }

            workspaces.set(owner.id, {
                id: owner.id,
                name: owner.name
            });
        }

        const nextCursor = results.at(-1)?.cursor;

        if (results.length < 100) {
            return Array.from(workspaces.values());
        }

        if (!nextCursor || seenCursors.has(nextCursor)) {
            throw Error(
                "Render workspace pagination could not complete."
            );
        }

        seenCursors.add(nextCursor);
        cursor = nextCursor;
    }

    throw Error(
        "Too many workspaces. Discovery could not complete."
    );
}
