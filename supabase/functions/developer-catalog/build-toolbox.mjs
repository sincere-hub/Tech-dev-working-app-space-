const workflowFile = "techdev-build.yml";
const workflowPath = ".github/workflows/" + workflowFile;

const validId = value =>
    Number.isSafeInteger(value) && value > 0;

const activeStatuses = new Set([
    "queued", "in_progress", "waiting",
    "requested", "pending"
]);

const failedStatuses = new Set([
    "failure", "timed_out", "startup_failure"
]);

export async function loadBuildToolbox(
    slug, token, github, canExecute
) {

    const prefix = "/repos/" + slug;
    const read = path => github(prefix + path, token);

    const repo = await read("");

    const branch = repo.default_branch;

    const baseUrl = "https://github.com/" + slug;

    const tasks = {

        configuration: read(
            "/contents?ref=" + encodeURIComponent(branch)
        ),

        artifacts: read(
            "/actions/artifacts?per_page=30"
        ),

        cache: read(
            "/actions/cache/usage"
        ),

        workflow: read(
            "/actions/workflows/" + workflowFile
        )

    };

    const result = {};

    await Promise.all(
        Object.entries(tasks).map(async ([name, task]) => {
            try {
                result[name] = {
                    data: await task
                };
            } catch (error) {
                result[name] = {
                    error: Number(error?.status) || 0
                };
            }
        })
    );

    const files = new Set(
        (Array.isArray(result.configuration.data)
            ? result.configuration.data : [])
            .map(file => file.name)
    );

    const knownFiles = [

        ["package.json", "JavaScript / Node.js"],
        ["package-lock.json", "npm lockfile"],
        ["pnpm-lock.yaml", "pnpm lockfile"],
        ["yarn.lock", "Yarn lockfile"],
        ["vite.config.js", "Vite build configuration"],
        ["vite.config.ts", "Vite build configuration"],
        ["pom.xml", "Maven"],
        ["build.gradle", "Gradle"],
        ["build.gradle.kts", "Gradle"],
        ["Cargo.toml", "Cargo / Rust"],
        ["Cargo.lock", "Cargo lockfile"],
        ["go.mod", "Go modules"],
        ["go.sum", "Go checksums"],
        ["requirements.txt", "Python dependencies"],
        ["pyproject.toml", "Python project"],
        ["uv.lock", "Python lockfile"],
        ["Dockerfile", "Container build"],
        ["Makefile", "Make"]

    ];

    const configuration = knownFiles
        .filter(([name]) => files.has(name))
        .map(([name,type]) => ({
            name,
            type,
            url: baseUrl +
                "/blob/" +
                encodeURIComponent(branch) +
                "/" + encodeURIComponent(name)
        }));

    const artifacts =
        (result.artifacts.data?.artifacts || [])
            .map(row => ({

                id: row.id,
                name: row.name,
                size: row.size_in_bytes,
                expired: row.expired,
                expiresAt: row.expires_at,
                createdAt: row.created_at,
                digest: row.digest || null,

                url: validId(row.workflow_run?.id)
                    ? baseUrl + "/actions/runs/" +
                        row.workflow_run.id
                    : null

            }));

    const workflow = result.workflow.data;

    let runs = [];
    let runError = false;

    if (workflow?.path === workflowPath) {

        try {

            const data = await read(
                "/actions/workflows/" +
                workflowFile +
                "/runs?per_page=10"
            );

            runs = (data.workflow_runs || [])
                .filter(run =>
                    run.event === "workflow_dispatch" &&
                    run.head_branch === branch
                )
                .map(run => ({

                    id: run.id,
                    number: run.run_number,
                    attempt: run.run_attempt,
                    status: run.conclusion || run.status,
                    commit: run.head_sha?.slice(0,7),
                    createdAt: run.created_at,

                    url: baseUrl +
                        "/actions/runs/" + run.id

                }));

        } catch {
            runError = true;
        }
    }

    return {

        branch,

        canExecute: Boolean(
            canExecute &&
            token &&
            workflow?.path === workflowPath &&
            workflow?.state === "active"
        ),

        workflowAvailable:
            workflow?.path === workflowPath &&
            workflow?.state === "active",

        configuration,
        artifacts,
        runs,

        cache: result.cache.data
            ? {
                bytes: result.cache.data.active_caches_size_in_bytes,
                count: result.cache.data.active_caches_count
              }
            : null,

        errors: {

            configuration: Boolean(result.configuration.error),
            artifacts: Boolean(result.artifacts.error),
            cache: Boolean(result.cache.error),
            workflow: result.workflow.error || null,
            runs: runError

        },

        artifactTotal:
            result.artifacts.data?.total_count ?? null,

        configurationUrl:
            baseUrl + "/tree/" + encodeURIComponent(branch),

        actionsUrl: baseUrl + "/actions"

    };
}


export async function executeBuildAction(
    slug, token, github, body
) {

    if (!token) {
        throw Error("GitHub execution credentials unavailable.");
    }

    const prefix = "/repos/" + slug;

    const repo = await github(prefix, token);

    const workflow = await github(
        prefix + "/actions/workflows/" + workflowFile,
        token
    );

    if (
        workflow.path !== workflowPath ||
        workflow.state !== "active"
    ) {

        throw Error(
            "The dedicated build workflow is not active."
        );
    }

    async function post(path, payload) {

        const response = await fetch(
            "https://api.github.com" + prefix + path,
            {
                method: "POST",
                headers: {
                    Authorization: "Bearer " + token,
                    Accept: "application/vnd.github+json",
                    "Content-Type": "application/json",
                    "User-Agent": "TechDev-Build-System",
                    "X-GitHub-Api-Version": "2022-11-28"
                },
                body: payload
                    ? JSON.stringify(payload)
                    : undefined,
                redirect: "error",
                signal: AbortSignal.timeout(15000)
            }
        );

        if (!response.ok) {

            throw Error(
                "GitHub rejected the build action (HTTP " +
                response.status +
                "). Check Actions write permission and workflow state."
            );
        }
    }

    if (body.buildAction === "start") {

        const recent = await github(

            prefix +
            "/actions/workflows/" + workflowFile +
            "/runs?branch=" +
            encodeURIComponent(repo.default_branch) +
            "&per_page=20",

            token
        );

        if (!Array.isArray(recent.workflow_runs)) {
            throw Error("Could not verify current build activity.");
        }

        if (recent.workflow_runs.some(
            run => activeStatuses.has(run.status)
        )) {

            throw Error(
                "A build is already queued or running."
            );
        }

        await post(
            "/actions/workflows/" +
            workflowFile + "/dispatches",
            {
                ref: repo.default_branch
            }
        );

        return {
            message: "Build request accepted by GitHub."
        };
    }

    const id = Number(body.runId);

    if (!validId(id)) {
        throw Error("Invalid build run.");
    }

    const run = await github(
        prefix + "/actions/runs/" + id,
        token
    );

    if (
        run.workflow_id !== workflow.id ||
        run.event !== "workflow_dispatch" ||
        run.head_branch !== repo.default_branch
    ) {

        throw Error(
            "Only dedicated manual build runs can be managed here."
        );
    }

    if (body.buildAction === "retry") {

        if (
            run.status !== "completed" ||
            !failedStatuses.has(run.conclusion)
        ) {

            throw Error("Select a failed build to retry.");
        }

        await post(
            "/actions/runs/" + id + "/rerun-failed-jobs"
        );

        return {
            message: "Build retry requested."
        };
    }

    if (body.buildAction === "cancel") {

        if (!activeStatuses.has(run.status)) {
            throw Error("This build is not running or queued.");
        }

        await post(
            "/actions/runs/" + id + "/cancel"
        );

        return {
            message: "Build cancellation requested."
        };
    }

    throw Error("Unknown build action.");
}
