
const BATCH_SIZE = 12;
const MAX_FILES = 600;
const MAX_FILE_SIZE = 128 * 1024;

export async function directCodeSearch(
    slug, token, github, body
) {

    const term = String(body.term || "")
        .trim()
        .toLowerCase();

    if (
        term.length < 2 ||
        term.length > 100 ||
        /[\r\n\u0000]/.test(term)
    ) {

        throw Error("Enter a search term of 2–100 characters.");
    }

    const extension = String(body.extension || "")
        .toLowerCase();

    const directory = String(body.directory || "")
        .trim()
        .replace(/\/+$/, "");

    const page = Number(body.page || 1);

    if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        page > 50
    ) {

        throw Error("Invalid source search page.");
    }

    if (
        extension &&
        !/^[a-z0-9]{1,12}$/.test(extension)
    ) {

        throw Error("Invalid file extension.");
    }

    if (
        directory &&
        (
            !/^[a-zA-Z0-9_./-]+$/.test(directory) ||
            directory.startsWith("/") ||
            directory.split("/").includes("..")
        )
    ) {

        throw Error("Invalid directory.");
    }

    const prefix = "/repos/" + slug;

    const read = path => github(prefix + path, token);

    const repository = await read("");

    const branch = repository.default_branch;

    const commit = await read(
        "/commits/" + encodeURIComponent(branch)
    );

    const treeSha = commit.commit?.tree?.sha;

    if (!/^[a-f0-9]{40}$/i.test(treeSha || "")) {
        throw Error("Could not identify the repository tree.");
    }

    const tree = await read(
        "/git/trees/" + treeSha + "?recursive=1"
    );

    if (!Array.isArray(tree.tree)) {
        throw Error("Could not retrieve repository files.");
    }

    const candidates = tree.tree.filter(file =>

        file.type === "blob" &&

        ["100644", "100755"].includes(file.mode) &&

        Number.isFinite(file.size) &&

        file.size <= MAX_FILE_SIZE &&

        /^[a-f0-9]{40}$/i.test(file.sha || "") &&

        !/(^|\/)(node_modules|dist|coverage|td-backups|vendor)(\/|$)/
            .test(file.path) &&

        /\.(js|jsx|ts|tsx|mjs|cjs|css|html|json|sql|java|py|go|rs|php|rb|cs|cpp|c|h|md|txt|yaml|yml|xml|sh|vue|svelte)$/i
            .test(file.path) &&

        (
            !extension ||
            file.path.toLowerCase().endsWith("." + extension)
        ) &&

        (
            !directory ||
            file.path.startsWith(directory + "/")
        )

    );

    candidates.sort((a,b) => {

        const aMatch =
            a.path.toLowerCase().includes(term);

        const bMatch =
            b.path.toLowerCase().includes(term);

        return Number(bMatch) - Number(aMatch) ||
            a.path.localeCompare(b.path);
    });

    const available = candidates.slice(0, MAX_FILES);

    const offset = (page - 1) * BATCH_SIZE;

    const batch = available.slice(
        offset,
        offset + BATCH_SIZE
    );

    const matches = [];

    let scanned = 0;
    let failed = 0;

    for (let index=0; index<batch.length; index+=4) {

        const results = await Promise.allSettled(

            batch.slice(index,index+4).map(async file => {

                const blob = await read(
                    "/git/blobs/" + file.sha
                );

                if (
                    blob.encoding !== "base64" ||
                    typeof blob.content !== "string" ||
                    blob.size > MAX_FILE_SIZE
                ) {

                    return null;
                }

                const text = new TextDecoder(
                    "utf-8", {fatal:true}
                ).decode(

                    Uint8Array.from(

                        atob(blob.content.replace(/\s/g,"")),

                        char => char.charCodeAt(0)

                    )

                );

                if (text.includes("\u0000")) {
                    return null;
                }

                const lines = text.split(/\r?\n/);

                const line = lines.findIndex(value =>
                    value.toLowerCase().includes(term)
                );

                const pathMatch =
                    file.path.toLowerCase().includes(term);

                if (line < 0 && !pathMatch) {
                    return {scanned:true,match:null};
                }

                return {

                    scanned:true,

                    match:{

                        path:file.path,
                        sha:file.sha,
                        name:file.path.split("/").at(-1),

                        line:line >= 0 ? line+1 : null,

                        snippet:line >= 0
                            ? lines[line].trim().slice(0,300)
                            : "Matching file path"

                    }
                };
            })
        );

        for (const result of results) {

            if (
                result.status === "rejected" ||
                !result.value
            ) {

                failed++;
                continue;
            }

            scanned++;

            if (result.value.match) {
                matches.push(result.value.match);
            }
        }
    }

    if (batch.length && !scanned) {

        throw Error(
            "Source files could not be read. " +
            "Check GitHub Contents read permission and API limits."
        );
    }

    return {

        matches,

        total:null,

        more:offset + BATCH_SIZE < available.length,

        incomplete:
            Boolean(tree.truncated) ||
            candidates.length > MAX_FILES ||
            failed > 0,

        scan:{

            branch,
            commit:commit.sha,

            scanned,
            failed,

            from:batch.length ? offset+1 : 0,

            to:offset+batch.length,

            available:available.length,

            candidates:candidates.length

        }

    };
}
