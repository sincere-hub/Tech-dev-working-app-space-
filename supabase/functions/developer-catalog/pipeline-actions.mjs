import { validateDispatchInputs } from "./pipeline-advanced.mjs";

const active = new Set([
    "queued",
    "in_progress",
    "waiting",
    "pending",
    "requested"
]);

const failed = new Set([
    "failure",
    "timed_out",
    "startup_failure"
]);

const validId = value =>
    Number.isSafeInteger(value) && value > 0;

export async function handlePipelineAction(
    slug,
    token,
    github,
    body,
    authorized
) {

    const prefix = "/repos/" + slug;
    const read = path => github(prefix + path, token);

    const repo = await read("");

    const branch = repo.default_branch;

    const approved = new Set(
        (Deno.env.get("TD_CI_WORKFLOWS") || "")
            .split(",")
            .map(value => value.trim())
            .filter(Boolean)
    );

    function allowed(workflow) {

        return Boolean(

            authorized &&
            token &&
            workflow.state === "active" &&
            approved.has(workflow.path) &&

            workflow.path !==
                ".github/workflows/techdev-build.yml"
        );
    }

    if (body.pipelineAction === "inspect") {

        const result = await read(
            "/actions/workflows?per_page=100"
        );

        if (!Array.isArray(result.workflows)) {
            throw Error("Invalid workflow inventory.");
        }

        return {

            branch,

            workflows: result.workflows.map(workflow => ({

                id: workflow.id,
                name: workflow.name,
                path: workflow.path,
                state: workflow.state,

                canExecute: allowed(workflow),

                url: "https://github.com/" + slug +
                    "/actions/workflows/" +
                    encodeURIComponent(
                        workflow.path.split("/").at(-1)
                    )

            })),

            truncated:
                result.total_count > result.workflows.length,

            authorized
        };
    }

    if (!authorized || !token) {

        throw Error(
            "Pipeline execution is not authorized for this repository."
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
                    "User-Agent": "TechDev-CI-CD",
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
                "GitHub rejected the operation (HTTP " +
                response.status +
                "). Check Actions permissions, workflow inputs " +
                "and the current pipeline status."
            );
        }
    }

    if (body.pipelineAction === "start") {

        const id = Number(body.workflowId);

        if (!validId(id)) {
            throw Error("Invalid workflow.");
        }

        const workflow = await read(
            "/actions/workflows/" + id
        );

        if (!allowed(workflow)) {
            throw Error("This workflow is not enabled for execution.");
        }

        const result = await read(
            "/actions/workflows/" + id +
            "/runs?branch=" + encodeURIComponent(branch) +
            "&per_page=100"
        );

        if (!Array.isArray(result.workflow_runs)) {
            throw Error("Could not verify workflow activity.");
        }

        if (result.workflow_runs.some(
            run => active.has(run.status)
        )) {

            throw Error("This workflow already has an active run.");
        }

        await post(
            "/actions/workflows/" + id + "/dispatches",
            

        /* TD_CI_TYPED_INPUTS_V1 */

        {
            ref: branch,

            inputs: await validateDispatchInputs(
                slug,
                token,
                github,
                workflow,
                branch,
                body.inputs
            )
        }
    
        );

        return {
            message: "Pipeline execution requested."
        };
    }

    const id = Number(body.runId);

    if (!validId(id)) {
        throw Error("Invalid pipeline run.");
    }

    const run = await read("/actions/runs/" + id);

    const workflow = await read(
        "/actions/workflows/" + run.workflow_id
    );

    if (
        !allowed(workflow) ||

        run.head_repository?.full_name?.toLowerCase()
            !== slug.toLowerCase() ||

        run.head_branch !== branch ||

        !["push","workflow_dispatch"].includes(run.event)
    ) {

        throw Error(
            "Only authorized default-branch runs can be controlled."
        );
    }

    if (body.pipelineAction === "cancel") {

        if (!active.has(run.status)) {
            throw Error("This pipeline is no longer active.");
        }

        await post("/actions/runs/" + id + "/cancel");

        return {
            message: "Pipeline cancellation requested."
        };
    }

    if (body.pipelineAction === "retry") {

        if (
            run.status !== "completed" ||
            !failed.has(run.conclusion)
        ) {
            throw Error("Select a failed completed pipeline.");
        }

        await post(
            "/actions/runs/" + id + "/rerun-failed-jobs"
        );

        return {
            message: "Failed jobs queued for retry."
        };
    }

    if (body.pipelineAction === "rerun") {

        if (run.status !== "completed") {
            throw Error("Wait until this pipeline completes.");
        }

        await post("/actions/runs/" + id + "/rerun");

        return {
            message: "Pipeline rerun requested."
        };
    }

    throw Error("Unknown pipeline operation.");
}

