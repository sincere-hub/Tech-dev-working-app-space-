import { githubWorkspace } from "./github.mjs";

import { createClient } from "npm:@supabase/supabase-js@2";
import {
            renderAdapter,
            discoverRenderWorkspaces
        } from "./render.mjs";

const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers":
        "authorization,apikey,content-type,x-client-info",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Cache-Control": "no-store"
};

const reply = (status: number, body: unknown) =>
    Response.json(body, {status, headers});

async function checked(query: any) {

    const {data, error} = await query;

    if (error) throw Error(error.message);

    return data;
}

const table = "td_idp_personal_environments";

function clean(value: unknown, max = 500) {
    return String(value ?? "").trim().slice(0, max);
}

/* Personal repository access.
   Never use the company's connected GitHub credentials. */

async function verifyRepo(
    repository: string,
    branch: string,
    token: string
) {

    const match = repository.match(
        /^https:\/\/github\.com\/([a-zA-Z0-9-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git)?\/?$/
    );

    if (!match) {
        throw Error("Enter a valid GitHub repository URL.");
    }

    async function github(path: string) {

        const response = await fetch(
            "https://api.github.com" + path,
            {
                headers: {
                    Accept: "application/vnd.github+json",
                    "User-Agent": "TechDev-IDP",
                    ...(token
                        ? {Authorization: "Bearer " + token}
                        : {})
                },
                redirect: "error",
                signal: AbortSignal.timeout(15000)
            }
        );

        if (!response.ok) {
            throw Error(
                "GitHub repository access could not be verified."
            );
        }

        return response.json();
    }

    const slug = match[1] + "/" + match[2];

    const repo = await github("/repos/" + slug);

    // Private organization/company repositories must remain
    // in the governed company workflow.

    if (repo.private) {

        if (!token) {
            throw Error("A personal GitHub token is required.");
        }

        const profile = await github("/user");

        if (
            repo.owner?.login !== profile.login ||
            repo.owner?.type !== "User"
        ) {
            throw Error(
                "Private repositories must belong to your " +
                "personal GitHub account."
            );
        }
    }

    await github(
        "/repos/" + slug +
        "/branches/" + encodeURIComponent(branch)
    );

    return "https://github.com/" + repo.full_name;
}


Deno.serve(async req => {

    if (req.method === "OPTIONS") {
        return new Response("ok", {headers});
    }

    if (req.method !== "POST") {
        return reply(405, {error: "Use POST."});
    }

    try {

        const authHeader =
            req.headers.get("Authorization") || "";

        if (!/^Bearer\s+\S+$/i.test(authHeader)) {
            return reply(401, {error: "Sign in again."});
        }

        const url = Deno.env.get("SUPABASE_URL")!;

        const user = createClient(
            url,
            Deno.env.get("SUPABASE_ANON_KEY")!,
            {
                global: {
                    headers: {Authorization: authHeader}
                },
                auth: {persistSession: false}
            }
        );

        const {data: auth, error} = await user.auth.getUser(
            authHeader.replace(/^Bearer\s+/i, "")
        );

        if (error || !auth.user) {
            return reply(401, {error: "Sign in again."});
        }

        if (!await checked(user.rpc("td_idp_allowed"))) {
            return reply(403, {error: "IDP access denied."});
        }

        const employeeId = auth.user.id;

        const db = createClient(
            url,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
            {auth: {persistSession: false}}
        );

        const raw = await req.text();

        if (raw.length > 20000) {
            return reply(413, {error: "Request too large."});
        }

        const body = JSON.parse(raw);

        const action = body.action;

        if (action === "list") {

            const records = await checked(
                db.from(table)
                    .select("*")
                    .eq("employee_id", employeeId)
                    .order("created_at", {ascending: false})
                    .limit(200)
            );

            return reply(200, records);
        }

        const key = clean(body.key, 4096);
        const owner = clean(body.owner, 100);
        const githubToken = String(body.githubToken || "")
            .trim()
            .replace(/^Bearer\s+/i, "")
            .trim();

        if (githubToken.length > 4096 ||
            /\s/.test(githubToken)) {
            throw Error("Invalid GitHub token format.");
        }

        // Approved adapter registry.
        // Additional providers can be added here.

        const adapters: Record<string, Function> = {
            render: renderAdapter
        };

        const provider = clean(body.provider || "render", 40);

        const makeAdapter = adapters[provider];

        if (!makeAdapter) {
            throw Error("Unsupported provider.");
        }

        /* TD_IDP_DISCOVER_ACTION_V1 */

        if (action === "discover") {

            if (provider !== "render") {
                throw Error(
                    "Automatic discovery is unavailable for this provider."
                );
            }

            const workspaces =
                await discoverRenderWorkspaces(key);

            return reply(200, {
                workspaces
            });
        }

        /* TD_IDP_AUTOMATION_V2 */

        if ([
            "repositories",
            "branches",
            "inspect",
            "template"
        ].includes(action)) {

            return reply(
                200,
                await githubWorkspace(
                    action,
                    githubToken,
                    body
                )
            );
        }

        const adapter = makeAdapter(key, owner);

        if (action === "provider_catalog") {

            await adapter.test();

            return reply(
                200,
                await adapter.catalog()
            );
        }

        if (action === "test") {
            return reply(200, await adapter.test());
        }

        if (action === "register") {

            await adapter.test();

            const name = clean(body.name, 100);
            const branch = clean(body.branch, 200) || "main";

            const repository = await verifyRepo(
                clean(body.repository, 500),
                branch,
                githubToken
            );

            const b = body.blueprint || {};

            const blueprint = {
                runtime: clean(b.runtime, 20),
                root: clean(b.root, 200),
                build: clean(b.build, 500),
                publish: clean(b.publish, 200),
                start: clean(b.start, 500)
            };

            if (
                !name ||
                !["static", "node"].includes(blueprint.runtime) ||
                !blueprint.build
            ) {
                throw Error("Complete your project settings.");
            }

            if (
                blueprint.runtime === "static" &&
                !blueprint.publish
            ) {
                throw Error("Enter a publish directory.");
            }

            if (
                blueprint.runtime === "node" &&
                !blueprint.start
            ) {
                throw Error("Enter a server start command.");
            }

            const row = await checked(
                db.from(table).insert({

                    employee_id: employeeId,

                    provider,
                    owner_ref: owner,
                    name,
                    repository,
                    branch,
                    blueprint,

                    status: "registered"

                }).select("*").single()
            );

            return reply(200, row);
        }

        if (!["create", "status", "delete", "deploy", "history"].includes(action)) {
            throw Error("Unknown action.");
        }

        const row = await checked(
            db.from(table)
                .select("*")
                .eq("id", body.id)
                .eq("employee_id", employeeId)
                .maybeSingle()
        );

        if (!row) {
            return reply(404, {error: "Environment not found."});
        }

        if (
            row.provider !== provider ||
            row.owner_ref !== owner
        ) {
            throw Error(
                "Reconnect the provider workspace used " +
                "to register this project."
            );
        }

        await adapter.test();

        async function save(changes: object, expected: string) {

            const result = await checked(
                db.from(table)
                    .update({
                        ...changes,
                        updated_at: new Date().toISOString()
                    })
                    .eq("id", row.id)
                    .eq("employee_id", employeeId)
                    .eq("status", expected)
                    .select("*")
                    .maybeSingle()
            );

            if (!result) {
                throw Error(
                    "Environment changed. Refresh and try again."
                );
            }

            return result;
        }

        if (action === "history") {

            return reply(
                200,
                await adapter.history(row)
            );
        }

        if (action === "deploy") {

            if (!["ready","failed","unknown"].includes(row.status)) {

                throw Error(
                    "Refresh the environment before redeploying."
                );
            }

            await verifyRepo(
                row.repository,
                row.branch,
                githubToken
            );

            await save(
                {status: "provisioning"},
                row.status
            );

            try {

                const result = await adapter.deploy(row);

                return reply(
                    200,
                    await save(result, "provisioning")
                );

            } catch (error) {

                await save({
                    status: "unknown",
                    last_error:
                        "Deployment unconfirmed. Refresh its status."
                }, "provisioning").catch(() => {});

                throw error;
            }
        }

        if (action === "create") {

            if (row.status !== "registered") {
                throw Error(
                    "Check the existing environment before creating another."
                );
            }

            await verifyRepo(
                row.repository,
                row.branch,
                githubToken
            );

            await save({
                status: "provisioning",
                last_error: null
            }, "registered");

            try {

                const service = await adapter.create(row);

                return reply(200, await save({
                    status: "building",
                    external_id: service.id,
                    last_error: null
                }, "provisioning"));

            } catch (error) {

                await save({
                    status: "unknown",
                    last_error:
                        "Creation unconfirmed. Refresh provider status."
                }, "provisioning").catch(() => {});

                throw error;
            }
        }

        if (action === "status") {

            if (["registered","deleted"].includes(row.status)) {
                return reply(200, row);
            }

            // Avoid racing with an active provisioning request.
            if (
                ["provisioning","deleting"].includes(row.status) &&
                Date.now() - Date.parse(row.updated_at) < 90000
            ) {
                return reply(200, row);
            }

            const status = await adapter.status(row);

            return reply(200, await save({
                ...status,
                last_error: null
            }, row.status));
        }

        if (action === "delete") {

            if (
                !["ready","building","failed","unknown"]
                    .includes(row.status)
            ) {
                throw Error("Refresh environment status first.");
            }

            await save({
                status: "deleting"
            }, row.status);

            try {

                const result = await adapter.remove(row);

                return reply(200, await save(
                    result, "deleting"
                ));

            } catch (error) {

                await save({
                    status: "unknown",
                    last_error:
                        "Deletion unconfirmed. Check provider status."
                }, "deleting").catch(() => {});

                throw error;
            }
        }

    } catch (error) {

        return reply(400, {
            error: error instanceof Error
                ? error.message
                : "Personal environment request failed."
        });
    }
});

