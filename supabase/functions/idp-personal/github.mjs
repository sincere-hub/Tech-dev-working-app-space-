
export async function githubWorkspace(action, token, body) {

    /* TD_GITHUB_AUTH_FIX_V3 */

    token = String(token || "")
        .trim()
        .replace(/^Bearer\s+/i, "")
        .trim();

    if (/\s/.test(token)) {
        throw Error("GitHub token contains invalid whitespace.");
    }


    if (!token) {
        throw Error("Connect your personal GitHub account first.");
    }

    async function request(path, method = "GET", payload) {

        const response = await fetch(
            "https://api.github.com" + path,
            {
                method,
                headers: {
                    Authorization: "Bearer " + token,
                    "User-Agent": "TechDev-IDP",
                    Accept: "application/vnd.github+json",
                    "X-GitHub-Api-Version": "2022-11-28",
                    "Content-Type": "application/json"
                },
                body: payload
                    ? JSON.stringify(payload)
                    : undefined,
                redirect: "error",
                signal: AbortSignal.timeout(15000)
            }
        );

        

        /* TD_GITHUB_DIAGNOSTIC_V4 */

        if (response.status === 401 && path === "/user") {

            const digest = await crypto.subtle.digest(
                "SHA-256",
                new TextEncoder().encode(token)
            );

            const fingerprint = Array.from(
                new Uint8Array(digest)
            ).map(byte =>
                byte.toString(16).padStart(2, "0")
            ).join("").slice(0, 12);

            throw Error(
                "GitHub authentication failed (401). " +
                "Token length: " + token.length +
                " | Fingerprint: " + fingerprint
            );
        }

        if (!response.ok) {

            throw Error(
                "GitHub returned HTTP " +
                response.status +
                " during " +
                (path === "/user"
                    ? "account authentication"
                    : path.startsWith("/user/repos")
                        ? "repository discovery"
                        : "repository operation") +
                ". Check your GitHub connection."
            );
        }

        return response.json();
    }

    async function paginate(path) {

        const result = [];

        for (let page = 1; page <= 10; page++) {

            const separator = path.includes("?") ? "&" : "?";

            const rows = await request(
                path + separator +
                "per_page=100&page=" + page
            );

            if (!Array.isArray(rows)) {
                throw Error("Unexpected GitHub response.");
            }

            result.push(...rows);

            if (rows.length < 100) return result;
        }

        throw Error("Repository discovery exceeded its pagination limit.");
    }

    const profile = await request("/user");

    function summarize(repo) {

        return {
            id: repo.id,
            name: repo.name,
            slug: repo.full_name,
            repository: repo.html_url,
            description: repo.description,
            branch: repo.default_branch,
            language: repo.language,
            private: repo.private,
            template: repo.is_template
        };
    }

    if (action === "repositories") {

        const repositories = await paginate(
            "/user/repos?affiliation=owner&sort=updated"
        );

        return {
            login: profile.login,

            repositories: repositories.filter(repo =>
                repo.owner?.id === profile.id &&
                repo.owner?.type === "User" &&
                !repo.archived &&
                !repo.disabled
            ).map(summarize)
        };
    }

    const slug = String(body.slug || "");

    if (!/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(slug)) {
        throw Error("Invalid repository selection.");
    }

    const repo = await request("/repos/" + slug);

    if (
        repo.owner?.id !== profile.id ||
        repo.owner?.type !== "User" ||
        repo.archived ||
        repo.disabled
    ) {
        throw Error("Select an active personal repository.");
    }

    if (action === "branches") {

        const branches = await paginate(
            "/repos/" + slug + "/branches"
        );

        return {
            defaultBranch: repo.default_branch,
            branches: branches.map(branch => branch.name)
        };
    }

    if (action === "inspect") {

        const branch = String(
            body.branch || repo.default_branch
        );

        const root = String(body.root || "")
            .trim()
            .replace(/^\/+|\/+$/g, "");

        if (
            root.split("/").some(part =>
                part === ".." || part === "."
            )
        ) {
            throw Error("Invalid project directory.");
        }

        const directory = root
            ? "/" + root.split("/").map(encodeURIComponent).join("/")
            : "";

        const files = await request(
            "/repos/" + slug +
            "/contents" + directory +
            "?ref=" + encodeURIComponent(branch)
        );

        if (!Array.isArray(files)) {
            throw Error("Select a project directory.");
        }

        const names = new Set(
            files.map(file => file.name)
        );

        const result = {
            framework: "Unknown project",
            runtime: "",
            root,
            build: "",
            publish: "",
            start: "",
            warnings: []
        };

        if (names.has("package.json")) {

            const file = await request(
                "/repos/" + slug +
                "/contents" + directory +
                "/package.json?ref=" +
                encodeURIComponent(branch)
            );

            if (
                file.encoding !== "base64" ||
                file.type !== "file" ||
                file.size > 200000
            ) {
                throw Error("Unsupported package.json response.");
            }

            const bytes = Uint8Array.from(
                atob(file.content.replace(/\s/g, "")),
                character => character.charCodeAt(0)
            );

            const pkg = JSON.parse(
                new TextDecoder().decode(bytes)
            );

            const deps = {
                ...pkg.dependencies,
                ...pkg.devDependencies
            };

            const scripts = pkg.scripts || {};

            const install = names.has("package-lock.json")
                ? "npm ci"
                : "npm install";

            if (deps.next) {

                result.framework = "Next.js";
                result.runtime = "node";

            } else if (deps.express || deps.fastify || deps["@nestjs/core"]) {

                result.framework = "Node.js API";
                result.runtime = "node";

            } else if (deps.vite && scripts.build) {

                result.framework = "Vite";
                result.runtime = "static";
                result.publish = "dist";

            } else if (deps["react-scripts"] && scripts.build) {

                result.framework = "Create React App";
                result.runtime = "static";
                result.publish = "build";

            } else if (scripts.start) {

                result.framework = "Node.js";
                result.runtime = "node";
            }

            result.build = scripts.build
                ? install + " && npm run build"
                : install;

            result.start = scripts.start
                ? "npm start"
                : "";

            if (
                names.has("pnpm-lock.yaml") ||
                names.has("yarn.lock")
            ) {
                result.warnings.push(
                    "Review the package manager and build command."
                );
            }

            if (pkg.workspaces) {
                result.warnings.push(
                    "Monorepo detected. Verify the project root."
                );
            }

        } else if (names.has("index.html")) {

            result.framework = "HTML / CSS / JavaScript";
            result.runtime = "static";
            result.build = "echo Static website";
            result.publish = ".";

        } else {

            result.warnings.push(
                "Automatic configuration unavailable. " +
                "Select the correct project directory or configure manually."
            );
        }

        if (names.has("render.yaml")) {
            result.warnings.push(
                "Render Blueprint detected. Review its settings manually."
            );
        }

        return result;
    }

    if (action === "template") {

        if (!repo.is_template) {
            throw Error("This repository is not a GitHub template.");
        }

        const name = String(body.name || "").trim();

        if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(name)) {
            throw Error("Enter a valid new repository name.");
        }

        const created = await request(
            "/repos/" + slug + "/generate",
            "POST",
            {
                owner: profile.login,
                name,
                private: true,
                include_all_branches: false
            }
        );

        return summarize(created);
    }

    throw Error("Unknown GitHub operation.");
}

