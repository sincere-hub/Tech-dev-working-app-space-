import {directCodeSearch} from "./direct-code-search.mjs";

const PAGE_SIZE = 20;

function positiveId(value) {
    const number = Number(value);

    if (!Number.isSafeInteger(number) || number < 1) {
        throw Error("Invalid resource identifier.");
    }

    return number;
}

function encodePath(path) {
    return path.split("/").map(encodeURIComponent).join("/");
}

export async function reviewWorkspace(slug, token, github, body) {

    const prefix = "/repos/" + slug;
    const base = "https://github.com/" + slug;

    const read = path => github(prefix + path, token);

    const page = positiveId(body.page ?? 1);

    if (page > 50) {
        throw Error("Search page limit reached.");
    }

    const action = body.reviewAction;

    if (action === "pulls") {

        const state = ["open","closed","all"].includes(body.state)
            ? body.state
            : "open";

        const rows = await read(
            "/pulls?state=" + state +
            "&sort=updated&direction=desc" +
            "&per_page=" + PAGE_SIZE +
            "&page=" + page
        );

        return {

            pulls: rows.map(pr => ({

                number: pr.number,
                title: pr.title,
                author: pr.user?.login,
                draft: pr.draft,

                state: pr.merged_at
                    ? "merged"
                    : pr.draft && pr.state === "open"
                        ? "draft"
                        : pr.state,

                base: pr.base?.ref,
                head: pr.head?.ref,
                updatedAt: pr.updated_at,

                reviewers: (pr.requested_reviewers || [])
                    .map(user => user.login),

                url: base + "/pull/" + pr.number

            })),

            more: rows.length === PAGE_SIZE

        };
    }

    if (action === "detail") {

        const number = positiveId(body.number);

        const pr = await read("/pulls/" + number);

        const optional = {

            reviews: read(
                "/pulls/" + number + "/reviews?per_page=50"
            ),

            comments: read(
                "/pulls/" + number + "/comments?per_page=50"
            ),

            discussion: read(
                "/issues/" + number + "/comments?per_page=50"
            ),

            checks: read(
                "/commits/" +
                encodeURIComponent(pr.head.sha) +
                "/check-runs?per_page=50"
            )

        };

        const results = {};
        const unavailable = [];

        await Promise.all(
            Object.entries(optional).map(async ([key, promise]) => {
                try {
                    results[key] = await promise;
                } catch {
                    unavailable.push(key);
                }
            })
        );

        function comment(row) {
            return {

                id: row.id,
                author: row.user?.login,
                body: String(row.body || "").slice(0,12000),
                state: row.state,
                path: row.path,
                line: row.line || row.original_line,
                createdAt: row.submitted_at || row.created_at

            };
        }

        return {

            number,
            title: pr.title,
            description: String(pr.body || "").slice(0,20000),
            author: pr.user?.login,
            base: pr.base?.ref,
            head: pr.head?.ref,
            sha: pr.head.sha,

            state: pr.merged
                ? "merged"
                : pr.draft && pr.state === "open"
                    ? "draft"
                    : pr.state,

            mergeable: pr.mergeable,
            mergeState: pr.mergeable_state,

            additions: pr.additions,
            deletions: pr.deletions,
            changedFiles: pr.changed_files,
            commits: pr.commits,

            reviews: (results.reviews || []).map(comment),
            comments: (results.comments || []).map(comment),
            discussion: (results.discussion || []).map(comment),

            checks: (results.checks?.check_runs || [])
                .map(check => ({

                    id: check.id,
                    name: check.name,
                    status: check.conclusion || check.status

                })),

            unavailable,

            url: base + "/pull/" + number

        };
    }

    if (action === "files") {

        const number = positiveId(body.number);

        const rows = await read(
            "/pulls/" + number +
            "/files?per_page=10&page=" + page
        );

        return {

            files: rows.map(file => ({

                path: file.filename,
                previousPath: file.previous_filename,
                status: file.status,
                additions: file.additions,
                deletions: file.deletions,

                patch: String(file.patch || "").slice(0,24000),

                truncated: Boolean(
                    file.patch && file.patch.length > 24000
                )

            })),

            more: rows.length === 10

        };
    }

    

        /* TD_DIRECT_CODE_SEARCH_V1 */

        if (action === "direct-search") {

            return await directCodeSearch(
                slug,
                token,
                github,
                body
            );
        }

        if (action === "search") {
    

        const term = String(body.term || "").trim();

        if (term.length < 2 || term.length > 100) {
            throw Error("Enter a search term of 2–100 characters.");
        }

        if (/[\r\n\u0000]/.test(term)) {
            throw Error("Search must contain a single line.");
        }

        const extension = String(body.extension || "");

        const directory = String(body.directory || "").trim();

        if (extension && !/^[a-zA-Z0-9]{1,12}$/.test(extension)) {
            throw Error("Invalid file extension.");
        }

        if (
            directory &&
            (
                !/^[a-zA-Z0-9_./-]{1,150}$/.test(directory) ||
                directory.split("/").some(part => part === "..")
            )
        ) {
            throw Error("Invalid directory filter.");
        }

        const literal = term.replace(/[\\"]/g, "\\$&");

        const query = [

            "repo:" + slug,
            'in:file "' + literal + '"',

            extension ? "extension:" + extension : "",

            directory ? "path:" + directory : ""

        ].filter(Boolean).join(" ");

        const params = new URLSearchParams({
            q: query,
            per_page: String(PAGE_SIZE),
            page: String(page)
        });

        const result = await github(
            "/search/code?" + params.toString(),
            token
        );

        if (!Array.isArray(result.items)) {
            throw Error("Invalid GitHub search response.");
        }

        const matches = result.items.filter(item =>

            item.repository?.full_name?.toLowerCase() ===
                slug.toLowerCase() &&

            typeof item.path === "string" &&

            /^[a-f0-9]{40}$/i.test(item.sha)

        ).map(item => ({

            path: item.path,
            sha: item.sha,
            name: item.name

        }));

        return {

            matches,
            total: result.total_count,

            incomplete: Boolean(result.incomplete_results),

            more:
                page * PAGE_SIZE <
                Math.min(result.total_count,1000)

        };
    }

    if (action === "preview") {

        const path = String(body.path || "");

        if (
            !path ||
            path.length > 1000 ||
            path.startsWith("/") ||
            path.split("/").some(
                part => !part || part === "." || part === ".."
            )
        ) {
            throw Error("Invalid source file.");
        }

        const repo = await read("");

        const branch = repo.default_branch;

        const file = await read(
            "/contents/" + encodePath(path) +
            "?ref=" + encodeURIComponent(branch)
        );

        if (
            file.type !== "file" ||
            file.encoding !== "base64" ||
            file.size > 128 * 1024
        ) {
            throw Error(
                "Preview unavailable for large or unsupported files."
            );
        }

        if (file.sha !== body.sha) {
            throw Error("File changed. Refresh the search results.");
        }

        const text = new TextDecoder("utf-8",{
            fatal: true
        }).decode(

            Uint8Array.from(

                atob(file.content.replace(/\s/g,"")),

                character => character.charCodeAt(0)

            )

        );

        if (text.includes("\u0000")) {
            throw Error("Binary files cannot be previewed.");
        }

        return {

            path,
            text,
            sha: file.sha,
            branch,

            url: base + "/blob/" +
                encodeURIComponent(branch) +
                "/" + encodePath(path)

        };
    }

    throw Error("Unknown code workspace operation.");
}

