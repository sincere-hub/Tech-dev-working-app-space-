
const testPattern =
    /\b(test|tests|testing|jest|vitest|pytest|playwright|cypress|junit|mocha)\b/i;

const setupPattern =
    /^(setup|set up|install|download|upload|checkout|post |pre )/i;

function duration(start,end) {

    const seconds = Math.floor(
        (Date.parse(end) - Date.parse(start)) / 1000
    );

    return Number.isFinite(seconds) && seconds >= 0
        ? seconds
        : null;
}

export async function loadTestResults(
    slug, token, github, target
) {

    if (!target?.commit) {
        return {
            runs: [],
            steps: [],
            partial: false
        };
    }

    const prefix = "/repos/" + slug + "/actions/runs";

    const result = await github(
        prefix +
        "?head_sha=" + encodeURIComponent(target.commit) +
        "&branch=" + encodeURIComponent(target.branch) +
        "&per_page=5",
        token
    );

    if (!Array.isArray(result.workflow_runs)) {
        throw Error("Invalid GitHub workflow response.");
    }

    const runs = result.workflow_runs.filter(run =>

        run.head_sha === target.commit &&
        run.head_branch === target.branch &&

        run.head_repository?.full_name?.toLowerCase()
            === slug.toLowerCase()

    );

    const responses = await Promise.allSettled(

        runs.map(async run => {

            const result = await github(
                prefix + "/" + run.id +
                "/jobs?filter=latest&per_page=100",
                token
            );

            if (!Array.isArray(result.jobs)) {
                throw Error("Invalid GitHub jobs response.");
            }

            const steps = result.jobs.flatMap(job =>

                (job.steps || [])

                    .filter(step =>

                        testPattern.test(step.name) &&
                        !setupPattern.test(step.name)

                    )

                    .map(step => ({

                        id: job.id + ":" + step.number,

                        runId: run.id,
                        workflow: run.name,
                        job: job.name,
                        name: step.name,

                        status:
                            step.conclusion ||
                            step.status ||
                            "unknown",

                        seconds: duration(
                            step.started_at,
                            step.completed_at
                        ),

                        createdAt: run.created_at,

                        url: "https://github.com/" +
                            slug +
                            "/actions/runs/" + run.id +
                            "/job/" + job.id

                    }))

            );

            return {

                steps,

                truncated:
                    result.total_count > result.jobs.length

            };
        })
    );

    const available = responses.filter(
        result => result.status === "fulfilled"
    );

    if (runs.length && !available.length) {
        throw Error(
            "Could not read test jobs. Check Actions read permission."
        );
    }

    return {

        runs: runs.map(run => ({

            id: run.id,
            name: run.name,
            status: run.conclusion || run.status,
            createdAt: run.created_at,

            url: "https://github.com/" +
                slug + "/actions/runs/" + run.id

        })),

        steps: available.flatMap(
            result => result.value.steps
        ),

        partial:

            available.length < runs.length ||

            available.some(
                result => result.value.truncated
            ) ||

            Number(result.total_count) > 5,

        commit: target.commit,

        actionsUrl:
            "https://github.com/" + slug + "/actions"

    };
}

