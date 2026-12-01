import {unzipSync} from "npm:fflate@0.8.2";

const workflowFile = "techdev-qa.yml";

const workflowPath =
    ".github/workflows/" + workflowFile;

const maxBytes = 1024 * 1024;

async function readBounded(response) {

    if (!response.ok || !response.body) {
        throw Error("Assessment report download failed.");
    }

    const reader = response.body.getReader();

    const chunks = [];

    let total = 0;

    try {

        while (true) {

            const {done,value} = await reader.read();

            if (done) break;

            total += value.length;

            if (total > maxBytes) {
                throw Error("Assessment archive exceeds its size limit.");
            }

            chunks.push(value);
        }

    } finally {

        await reader.cancel().catch(()=>{});
    }

    const bytes = new Uint8Array(total);

    let offset = 0;

    for (const chunk of chunks) {

        bytes.set(chunk,offset);
        offset += chunk.length;
    }

    return bytes;
}

async function downloadReport(slug,artifact,token) {

    if (
        !Number.isSafeInteger(artifact.id) ||
        artifact.id <= 0 ||
        artifact.size_in_bytes > maxBytes
    ) {

        throw Error("Invalid assessment artifact.");
    }

    const response = await fetch(

        "https://api.github.com/repos/" + slug +
        "/actions/artifacts/" + artifact.id + "/zip",

        {
            headers:{
                Authorization:"Bearer " + token,
                Accept:"application/vnd.github+json",
                "X-GitHub-Api-Version":"2022-11-28",
                "User-Agent":"TechDev-QA"
            },

            redirect:"manual",

            signal:AbortSignal.timeout(15000)
        }
    );

    if (response.status !== 302) {

        throw Error(
            "Could not access assessment artifact (HTTP " +
            response.status + ")."
        );
    }

    const url = new URL(
        response.headers.get("location") || ""
    );

    if (

        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.port ||

        !(
            url.hostname.endsWith(".blob.core.windows.net") ||
            url.hostname.endsWith(".githubusercontent.com") ||
            url.hostname.endsWith(".actions.githubusercontent.com")
        )

    ) {

        throw Error("Unrecognized report storage host.");
    }

    // The GitHub credential is not forwarded.

    const download = await fetch(url,{

        redirect:"error",

        signal:AbortSignal.timeout(15000)

    });

    const archive = await readBounded(download);

    const files = unzipSync(archive,{

        filter:file =>

            file.name === "techdev-qa-report.json" &&

            file.originalSize <= maxBytes

    });

    const report = files["techdev-qa-report.json"];

    if (!report || report.length > maxBytes) {

        throw Error("Assessment report missing or too large.");
    }

    return JSON.parse(
        new TextDecoder().decode(report)
    );
}

export async function automaticQA(
    slug,token,github,body,target
) {

    const allowed = new Set(

        (Deno.env.get("TD_QA_REPOS") || "")
            .split(",")
            .map(value=>value.trim().toLowerCase())
            .filter(Boolean)

    );

    if (!allowed.has(slug.toLowerCase())) {

        throw Error(
            "Automatic testing is not configured for this repository."
        );
    }

    if (!token || !target.commit) {

        throw Error("No accessible revision to assess.");
    }

    if (body.commit && body.commit !== target.commit) {

        throw Error(
            "Repository revision changed. Select the repository again."
        );
    }

    const prefix = "/repos/" + slug;

    const read = path=>github(prefix+path,token);

    let workflow;

    try {

        workflow = await read(
            "/actions/workflows/" + workflowFile
        );

    } catch (error) {

        if (
            Number(error.status) === 404 ||
            String(error.message).includes("404")
        ) {

            throw Error(
                "Automatic QA workflow not found. " +
                "Ensure techdev-qa.yml exists on the " +
                "repository's default branch and that " +
                "the GitHub App has Actions permission."
            );
        }

        throw error;
    }

    if (
        workflow.path !== workflowPath ||
        workflow.state !== "active"
    ) {

        throw Error(
            "The automatic QA workflow is not installed or active."
        );
    }

    const result = await read(

        "/actions/workflows/" + workflowFile +

        "/runs?head_sha=" +
        encodeURIComponent(target.commit) +

        "&branch=" +
        encodeURIComponent(target.branch) +

        "&per_page=20"

    );

    if (!Array.isArray(result.workflow_runs)) {

        throw Error("Could not retrieve assessment history.");
    }

    const runs = result.workflow_runs.filter(run=>

        run.head_sha === target.commit &&

        run.head_branch === target.branch &&

        run.event === "workflow_dispatch" &&

        run.head_repository?.full_name?.toLowerCase()
            === slug.toLowerCase()

    );

    const latest = runs[0];

    const base = {

        repository:slug,

        branch:target.branch,

        commit:target.commit

    };

    if (!latest && body.testAction === "automatic-start") {

        const response = await fetch(

            "https://api.github.com" + prefix +
            "/actions/workflows/" + workflowFile +
            "/dispatches",

            {

                method:"POST",

                headers:{
                    Authorization:"Bearer " + token,
                    Accept:"application/vnd.github+json",
                    "Content-Type":"application/json",
                    "User-Agent":"TechDev-QA",
                    "X-GitHub-Api-Version":"2022-11-28"
                },

                body:JSON.stringify({

                    ref:target.branch,

                    inputs:{
                        commit:target.commit
                    }

                }),

                redirect:"error",

                signal:AbortSignal.timeout(15000)
            }
        );

        if (!response.ok) {

            throw Error(
                "Could not start automatic testing (HTTP " +
                response.status +
                "). Verify Actions write permission."
            );
        }

        return {
            ...base,
            status:"queued"
        };
    }

    if (!latest) {

        return {
            ...base,
            status:"queued"
        };
    }

    const run = {

        ...base,

        runId:latest.id,

        status:latest.status,

        conclusion:latest.conclusion,

        url:"https://github.com/" + slug +
            "/actions/runs/" + latest.id

    };

    if (latest.status !== "completed") {

        return run;
    }

    const artifacts = await read(

        "/actions/runs/" + latest.id +
        "/artifacts?per_page=30"

    );

    const artifact = artifacts.artifacts?.find(item=>

        item.name === "techdev-qa-report" &&
        !item.expired

    );

    if (!artifact) {

        return {

            ...run,

            status:"unavailable",

            message:
                "The run ended without an available assessment report. Inspect the workflow logs."

        };
    }

    const report = await downloadReport(
        slug,artifact,token
    );

    if (

        report.version !== 1 ||

        report.commit !== target.commit ||

        report.repository?.toLowerCase() !==
            slug.toLowerCase() ||

        !Array.isArray(report.findings) ||

        report.findings.length > 180

    ) {

        throw Error("Assessment report verification failed.");
    }

    return {

        ...run,

        status:"ready",

        report

    };
}
