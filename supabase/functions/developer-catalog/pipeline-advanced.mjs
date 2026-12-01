import { parse } from "npm:yaml@2.8.1";

const env = name => Deno.env.get(name) || "";

const id = value => {
    const result = Number(value);
    if (!Number.isSafeInteger(result) || result <= 0) {
        throw Error("Invalid resource identifier.");
    }
    return result;
};

const encodePath = value =>
    value.split("/").map(encodeURIComponent).join("/");

const approvedPaths = () => new Set(
    env("TD_CI_WORKFLOWS").split(",")
        .map(value => value.trim())
        .filter(Boolean)
);

function validWorkflow(workflow) {
    return /^\.github\/workflows\/[\w.-]+\.ya?ml$/
        .test(workflow.path) &&
        workflow.path !== ".github/workflows/techdev-build.yml";
}

function decodeContent(file) {
    if (
        file.type !== "file" ||
        file.encoding !== "base64" ||
        file.size > 100000
    ) {
        throw Error("Unsupported workflow configuration.");
    }

    return new TextDecoder().decode(
        Uint8Array.from(
            atob(file.content.replace(/\s/g, "")),
            character => character.charCodeAt(0)
        )
    );
}

function encodeContent(text) {
    return btoa(
        Array.from(new TextEncoder().encode(text))
            .map(byte => String.fromCharCode(byte))
            .join("")
    );
}

function inputSchema(text) {
    const doc = parse(text, {
        schema: "core",
        maxAliasCount: 20
    });

    const event = doc?.on;

    const available =
        event === "workflow_dispatch" ||
        (Array.isArray(event) &&
            event.includes("workflow_dispatch")) ||
        (event &&
            typeof event === "object" &&
            Object.hasOwn(event, "workflow_dispatch"));

    if (!available) {
        return { manual: false, inputs: [] };
    }

    const inputs = Object.entries(
        event?.workflow_dispatch?.inputs || {}
    ).map(([name, value]) => ({
        name,
        description: String(value?.description || name),
        type: value?.type || "string",
        required: value?.required === true,
        default: value?.default,
        options: Array.isArray(value?.options)
            ? value.options.map(String)
            : []
    }));

    return { manual: true, inputs };
}

export async function validateDispatchInputs(
    slug, token, github, workflow, branch, supplied
) {
    const file = await github(
        "/repos/" + slug +
        "/contents/" + encodePath(workflow.path) +
        "?ref=" + encodeURIComponent(branch),
        token
    );

    const schema = inputSchema(decodeContent(file));

    if (!schema.manual) {
        throw Error("This workflow does not support manual execution.");
    }

    const values = supplied ?? {};

    if (
        typeof values !== "object" ||
        Array.isArray(values)
    ) {
        throw Error("Invalid workflow inputs.");
    }

    if (Object.keys(values).length > 25) {
        throw Error("Too many workflow inputs.");
    }

    const output = Object.create(null);

    for (const name of Object.keys(values)) {
        if (!schema.inputs.some(field => field.name === name)) {
            throw Error("Unrecognized workflow input: " + name);
        }
    }

    for (const field of schema.inputs) {
        const value = Object.hasOwn(values, field.name)
            ? values[field.name]
            : field.default;

        if (value === undefined || value === "") {
            if (field.required) {
                throw Error("Required input: " + field.name);
            }
            continue;
        }

        if (!["string","number","boolean"].includes(typeof value)) {
            throw Error("Invalid input: " + field.name);
        }

        if (String(value).length > 5000) {
            throw Error("Workflow input is too long.");
        }

        if (field.type === "boolean") {
            if (!["true","false"].includes(String(value))) {
                throw Error("Invalid boolean input.");
            }
            output[field.name] = String(value) === "true";
        } else if (field.type === "number") {
            const number = Number(value);
            if (!Number.isFinite(number)) {
                throw Error("Invalid numeric input.");
            }
            output[field.name] = number;
        } else {
            if (
                field.type === "choice" &&
                !field.options.includes(String(value))
            ) {
                throw Error("Invalid choice: " + field.name);
            }
            output[field.name] = String(value);
        }
    }

    return output;
}

export async function handleAdvancedPipeline(
    slug, token, github, body, employee
) {
    if (employee.role !== "admin" || !token) {
        throw Error("Advanced CI/CD requires administrator access.");
    }

    const prefix = "/repos/" + slug;
    const base = "https://github.com/" + slug;
    const read = path => github(prefix + path, token);

    const action = body.advancedAction;
    const repository = await read("");
    const branch = repository.default_branch;

    const canWrite =
        env("TD_CI_EXECUTION_REPO").toLowerCase() ===
        slug.toLowerCase();

    function requireWrite() {
        if (!canWrite) {
            throw Error("Execution is not enabled for this repository.");
        }
    }

    async function write(path, method, payload) {
        const response = await fetch(
            "https://api.github.com" + prefix + path,
            {
                method,
                headers: {
                    Authorization: "Bearer " + token,
                    Accept: "application/vnd.github+json",
                    "Content-Type": "application/json",
                    "User-Agent": "TechDev-CI-CD",
                    "X-GitHub-Api-Version": "2022-11-28"
                },
                body: JSON.stringify(payload),
                redirect: "error",
                signal: AbortSignal.timeout(20000)
            }
        );

        if (!response.ok) {
            throw Error(
                "GitHub rejected the operation (HTTP " +
                response.status +
                "). Check repository permissions."
            );
        }

        const text = await response.text();
        return text ? JSON.parse(text) : null;
    }

    if (action === "inspect") {
        const result = await read(
            "/actions/workflows?per_page=100"
        );

        return {
            branch,
            canWrite,
            renderConfigured: Boolean(
                canWrite &&
                env("TD_CI_RENDER_API_KEY") &&
                env("TD_CI_RENDER_SERVICE_ID")
            ),
            workflows: result.workflows
                .filter(validWorkflow)
                .map(workflow => ({
                    id: workflow.id,
                    name: workflow.name,
                    path: workflow.path,
                    canExecute:
                        canWrite &&
                        approvedPaths().has(workflow.path) &&
                        workflow.state === "active"
                }))
        };
    }

    if (action === "configuration" || action === "edit") {
        const workflow = await read(
            "/actions/workflows/" + id(body.workflowId)
        );

        if (!validWorkflow(workflow)) {
            throw Error("Unsupported workflow.");
        }

        const path = "/contents/" + encodePath(workflow.path);

        const file = await read(
            path + "?ref=" + encodeURIComponent(branch)
        );

        const text = decodeContent(file);
        const schema = inputSchema(text);

        if (action === "configuration") {
            return {
                text,
                sha: file.sha,
                ...schema,
                editable:
                    canWrite &&
                    approvedPaths().has(workflow.path)
            };
        }

        requireWrite();

        if (!approvedPaths().has(workflow.path)) {
            throw Error("Workflow editing is not enabled.");
        }

        if (
            typeof body.yaml !== "string" ||
            !body.yaml.trim() ||
            body.yaml.length > 100000
        ) {
            throw Error("Invalid workflow configuration.");
        }

        if (body.sha !== file.sha) {
            throw Error("Workflow changed. Reload before editing.");
        }

        const parsed = parse(body.yaml, {
            schema: "core",
            maxAliasCount: 20
        });

        if (!parsed?.on || !parsed?.jobs) {
            throw Error("Workflow must define events and jobs.");
        }

        if (body.yaml === text) {
            throw Error("No configuration changes detected.");
        }

        const head = await read(
            "/git/ref/heads/" + encodePath(branch)
        );

        const latestFile = await read(
            path + "?ref=" + head.object.sha
        );

        if (latestFile.sha !== file.sha) {
            throw Error("Workflow changed. Reload before editing.");
        }

        const editBranch =
            "techdev/ci-edit-" + crypto.randomUUID();

        await write("/git/refs", "POST", {
            ref: "refs/heads/" + editBranch,
            sha: head.object.sha
        });

        await write(path, "PUT", {
            message: "Update CI/CD workflow configuration",
            content: encodeContent(body.yaml),
            sha: file.sha,
            branch: editBranch
        });

        const pull = await write("/pulls", "POST", {
            title: "Update " + workflow.name,
            head: editBranch,
            base: branch,
            draft: true,
            body: "Workflow change proposed through TechDev CI/CD."
        });

        return {
            message: "Draft workflow pull request created.",
            url: base + "/pull/" + pull.number
        };
    }

    if (action === "jobs") {
        const runId = id(body.runId);

        const result = await read(
            "/actions/runs/" + runId +
            "/jobs?filter=latest&per_page=100"
        );

        return {
            jobs: result.jobs.map(job => ({
                id: job.id,
                name: job.name,
                status: job.status,
                conclusion: job.conclusion
            })),
            truncated: result.total_count > result.jobs.length
        };
    }

    if (action === "logs") {
        const jobId = id(body.jobId);

        const first = await fetch(
            "https://api.github.com" + prefix +
            "/actions/jobs/" + jobId + "/logs",
            {
                headers: {
                    Authorization: "Bearer " + token,
                    Accept: "application/vnd.github+json",
                    "User-Agent": "TechDev-CI-CD"
                },
                redirect: "manual",
                signal: AbortSignal.timeout(15000)
            }
        );

        if (first.status !== 302) {
            throw Error(
                "Job logs unavailable (HTTP " +
                first.status + ")."
            );
        }

        const location = new URL(
            first.headers.get("location") || ""
        );

        const host = location.hostname.toLowerCase();

        if (
            location.protocol !== "https:" ||
            location.username ||
            location.password ||
            location.port ||
            !(
                host.endsWith(".blob.core.windows.net") ||
                host.endsWith(".githubusercontent.com") ||
                host.endsWith(".actions.githubusercontent.com")
            )
        ) {
            throw Error("Unrecognized GitHub log download host.");
        }

        // Never forward the GitHub token to the storage host.

        const response = await fetch(location, {
            redirect: "error",
            signal: AbortSignal.timeout(20000)
        });

        if (!response.ok || !response.body) {
            throw Error("Log download failed.");
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        let text = "";
        let size = 0;
        let truncated = false;

        const limit = 256 * 1024;

        try {
            while (true) {
                const {done, value} = await reader.read();
                if (done) break;

                const remaining = limit - size;

                if (value.length > remaining) {
                    text += decoder.decode(
                        value.slice(0, remaining),
                        {stream: true}
                    );
                    truncated = true;
                    break;
                }

                size += value.length;
                text += decoder.decode(value, {stream: true});
            }
            text += decoder.decode();
        } finally {
            await reader.cancel().catch(() => {});
        }

        return {
            text: text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, ""),
            truncated
        };
    }

    if (action === "releases") {
        const [releases, tags] = await Promise.all([
            read("/releases?per_page=30"),
            read("/tags?per_page=100")
        ]);

        return {
            releases: releases.map(release => ({
                id: release.id,
                name: release.name,
                tag: release.tag_name,
                draft: release.draft,
                prerelease: release.prerelease,
                publishedAt: release.published_at,
                url: release.html_url
            })),
            tags: tags.map(tag => tag.name)
        };
    }

    async function verifyTag(tag) {
        if (
            typeof tag !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/.test(tag) ||
            tag.includes("..")
        ) {
            throw Error("Invalid release tag.");
        }

        await read("/git/ref/tags/" + encodePath(tag));
    }

    if (action === "draft-release") {
        requireWrite();
        await verifyTag(body.tag);

        const release = await write("/releases", "POST", {
            tag_name: body.tag,
            name: String(body.title || body.tag).slice(0,150),
            body: String(body.notes || "").slice(0,30000),
            draft: true,
            prerelease: body.prerelease === true
        });

        return {
            message: "Draft release created.",
            url: release.html_url
        };
    }

    if (action === "publish-release") {
        requireWrite();

        const releaseId = id(body.releaseId);
        const release = await read("/releases/" + releaseId);

        if (!release.draft) {
            throw Error("Select an unpublished draft release.");
        }

        await verifyTag(release.tag_name);

        const published = await write(
            "/releases/" + releaseId,
            "PATCH",
            {draft: false}
        );

        return {
            message: "Release published.",
            url: published.html_url
        };
    }

    if (["deployments","deploy","rollback"].includes(action)) {
        requireWrite();

        const key = env("TD_CI_RENDER_API_KEY");
        const serviceId = env("TD_CI_RENDER_SERVICE_ID");

        if (!key || !/^srv-[A-Za-z0-9]+$/.test(serviceId)) {
            throw Error("Company Render service is not configured.");
        }

        async function render(path, method = "GET", payload) {
            const response = await fetch(
                "https://api.render.com/v1/services/" +
                serviceId + path,
                {
                    method,
                    headers: {
                        Authorization: "Bearer " + key,
                        "Content-Type": "application/json"
                    },
                    body: payload
                        ? JSON.stringify(payload)
                        : undefined,
                    redirect: "error",
                    signal: AbortSignal.timeout(20000)
                }
            );

            if (!response.ok) {
                throw Error(
                    "Render returned HTTP " + response.status + "."
                );
            }

            const text = await response.text();
            return text ? JSON.parse(text) : null;
        }

        const service = await render("");

        const normalize = value =>
            String(value || "")
                .replace(/\/$/, "")
                .replace(/\.git$/, "")
                .toLowerCase();

        if (
            normalize(service.repo) !== normalize(base) ||
            service.branch !== branch
        ) {
            throw Error(
                "Render service does not match this repository and branch."
            );
        }

        const automaticOff =
            service.autoDeployTrigger === "off" ||
            (
                !service.autoDeployTrigger &&
                service.autoDeploy === "no"
            );

        const result = await render("/deploys?limit=20");

        const deploys = result.map(item => item.deploy);

        if (action === "deployments") {
            return {
                service: service.name,
                automaticOff,
                deployments: deploys.map(deployment => ({
                    id: deployment.id,
                    status: deployment.status,
                    commit: deployment.commit?.id,
                    createdAt: deployment.createdAt
                }))
            };
        }

        if (!automaticOff) {
            throw Error(
                "Disable automatic Render deployments before " +
                "using controlled deployment or rollback."
            );
        }

        const terminal = new Set([
            "live","deactivated","build_failed",
            "update_failed","pre_deploy_failed","canceled"
        ]);

        if (deploys.some(row => !terminal.has(row.status))) {
            throw Error(
                "A Render deployment may already be active."
            );
        }

        if (action === "rollback") {
            const target = deploys.find(row =>
                row.id === body.deployId &&
                row.status === "deactivated"
            );

            if (!target) {
                throw Error(
                    "Select a previous successful deployment."
                );
            }

            await render("/rollback", "POST", {
                deployId: target.id
            });

            return {
                message: "Rollback accepted by Render."
            };
        }

        // Deploy only the current default-branch commit
        // after an explicitly authorized CI workflow passes.

        const run = await read(
            "/actions/runs/" + id(body.runId)
        );

        const workflow = await read(
            "/actions/workflows/" + run.workflow_id
        );

        const head = await read(
            "/git/ref/heads/" + encodePath(branch)
        );

        if (
            run.conclusion !== "success" ||
            run.status !== "completed" ||
            run.head_branch !== branch ||
            run.head_sha !== head.object.sha ||
            run.head_repository?.full_name?.toLowerCase()
                !== slug.toLowerCase() ||
            !["push","workflow_dispatch"].includes(run.event) ||
            !validWorkflow(workflow) ||
            !approvedPaths().has(workflow.path)
        ) {
            throw Error(
                "Select a successful approved CI run for " +
                "the current default-branch commit."
            );
        }

        await render("/deploys", "POST", {
            commitId: run.head_sha,
            clearCache: "do_not_clear"
        });

        return {
            message: "Verified commit submitted to Render."
        };
    }

    throw Error("Unknown advanced pipeline operation.");
}
