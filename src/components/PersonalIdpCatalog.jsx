
import { useState, useEffect } from "react";

import {
    Github,
    Boxes,
    GitBranch,
    Rocket,
    RefreshCw,
    Server
} from "lucide-react";

export default function PersonalIdpCatalog({

    call,
    run,
    busy,
    connected,
    owner,
    token,
    setToken

}) {

    const [repositories, setRepositories] = useState([]);
    const [login, setLogin] = useState("");
    const [services, setServices] = useState([]);
    const [catalogError, setCatalogError] = useState("");
    const [catalogLoading, setCatalogLoading] = useState(false);

    const [search, setSearch] = useState("");
    const [selected, setSelected] = useState(null);

    const [branches, setBranches] = useState([]);
    const [branch, setBranch] = useState("");
    const [root, setRoot] = useState("");
    const [config, setConfig] = useState(null);

    const [template, setTemplate] = useState("");
    const [projectName, setProjectName] = useState("");

    useEffect(() => {

        setRepositories([]);
        setLogin("");
        setSelected(null);
        setConfig(null);
        setTemplate("");

    }, [token]);

    useEffect(() => {

        let alive = true;

        setServices([]);
        setCatalogError("");

        if (!connected) {
            setCatalogLoading(false);
            return;
        }

        setCatalogLoading(true);

        call("provider_catalog", {
            githubToken: ""
        }).then(data => {

            if (alive) {
                setServices(data || []);
            }

        }).catch(error => {

            if (alive) setCatalogError(error.message);

        }).finally(() => {

            if (alive) setCatalogLoading(false);
        });

        return () => {
            alive = false;
        };

    }, [connected, owner]);

    

    /* TD_GITHUB_TOKEN_INPUT_V5 */

    async function discover() {

        const credential = String(token || "").trim();

        if (
            !/^(github_pat_|ghp_)[A-Za-z0-9_]{30,}$/.test(credential)
        ) {

            await run(async () => {
                throw Error(
                    "Incomplete or invalid GitHub access token. " +
                    "Received " + credential.length +
                    " characters. Paste your complete token."
                );
            });

            return;
        }
    

        await run(async () => {

            const result = await call("repositories", {
                githubToken: token.trim(),
                key: "",
                owner: ""
            });

            setRepositories(result.repositories || []);
            setLogin(result.login);
        });
    }

    async function choose(repo) {

        setSelected(repo);
        setBranches([]);
        setConfig(null);
        setRoot("");

        await run(async () => {

            const result = await call("branches", {
                slug: repo.slug
            });

            setBranches(result.branches);
            setBranch(result.defaultBranch);

            const settings = await call("inspect", {
                slug: repo.slug,
                branch: result.defaultBranch,
                root: ""
            });

            setConfig(settings);
        });
    }

    async function inspect() {

        setConfig(null);

        await run(async () => {

            const settings = await call("inspect", {
                slug: selected.slug,
                branch,
                root
            });

            setConfig(settings);
        });
    }

    function change(field, value) {

        setConfig(previous => ({
            ...previous,
            [field]: value
        }));
    }

    async function deploy(event) {

        event.preventDefault();

        if (!connected || !selected || !config) return;

        if (!window.confirm(
            "Register and deploy " + selected.name +
            " using your personal Render workspace? " +
            "Provider limits and charges may apply."
        )) return;

        await run(async () => {

            const row = await call("register", {

                name: selected.name,
                repository: selected.repository,
                branch,

                blueprint: {
                    ...config,
                    root
                }
            });

            // Prevent accidental repeated registration.
            // A registered project remains recoverable
            // in My environments if provisioning fails.

            setSelected(null);
            setConfig(null);

            await call("create", {
                id: row.id
            });
        });
    }

    async function generate(event) {

        event.preventDefault();

        if (!window.confirm(
            "Create a new private GitHub repository from this template?"
        )) return;

        await run(async () => {

            const repo = await call("template", {

                slug: template,
                name: projectName

            });

            setRepositories(previous => [

                repo,

                ...previous.filter(row =>
                    row.id !== repo.id
                )

            ]);

            setProjectName("");
            setTemplate("");
        });
    }

    const visible = repositories.filter(repo =>

        [
            repo.name,
            repo.description,
            repo.language
        ].join(" ")
            .toLowerCase()
            .includes(search.toLowerCase())
    );

    const templates = repositories.filter(
        repo => repo.template
    );

    return (

        <section className="td-auto-catalog">

            <div className="td-personal-title">

                <Boxes size={20}/>

                <h3>Software catalog</h3>

            </div>

            <label>
                Personal GitHub access token

                

        <input
            type="password"
            name="td_personal_github_access_key"
            value={token}
            disabled={busy}
            autoComplete="new-password"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="github_pat_... or ghp_..."
            onChange={e => setToken(e.target.value)}
            onPaste={e => {
                e.preventDefault();

                setToken(
                    e.clipboardData
                        .getData("text")
                        .trim()
                );
            }}
        />
    

            </label>

            <button
                disabled={!token.trim() || busy}
                onClick={discover}
            >
                <Github size={16}/>

                {login
                    ? "Refresh repositories"
                    : "Discover GitHub repositories"}
            </button>

            {login && (

                <>

                    <p>
                        Connected as {login} ·
                        {" "}{repositories.length} repositories
                    </p>

                    <input
                        type="search"
                        placeholder="Search repositories"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                    />

                    <div className="td-auto-repositories">

                        {visible.map(repo => (

                            <button
                                type="button"
                                key={repo.id}
                                disabled={busy}
                                onClick={() => choose(repo)}
                            >

                                <Github size={20}/>

                                <span>

                                    <strong>{repo.name}</strong>

                                    <small>
                                        {repo.language || "Project"}
                                        {" · "}
                                        {repo.private
                                            ? "Private"
                                            : "Public"}
                                    </small>

                                </span>

                                <GitBranch size={16}/>

                            </button>

                        ))}

                        {!visible.length && (
                            <p>No matching repositories.</p>
                        )}

                    </div>

                </>

            )}

            {selected && (

                <form onSubmit={deploy}>

                    <div className="td-personal-wide">

                        <h3>Deploy {selected.name}</h3>

                        <p>
                            Review the automatically detected settings
                            before deploying.
                        </p>

                    </div>

                    <label>
                        Branch

                        <select
                            value={branch}
                            disabled={busy}
                            onChange={e => {

                                setBranch(e.target.value);
                                setConfig(null);
                            }}
                        >

                            {branches.map(value => (

                                <option key={value}>
                                    {value}
                                </option>

                            ))}

                        </select>

                    </label>

                    <label>
                        Project directory

                        <input
                            value={root}
                            disabled={busy}
                            placeholder="Repository root"
                            onChange={e => {

                                setRoot(e.target.value);
                                setConfig(null);
                            }}
                        />

                    </label>

                    <button
                        type="button"
                        disabled={busy || !branch}
                        onClick={inspect}
                    >
                        <RefreshCw size={15}/>
                        Detect configuration
                    </button>

                    {config && (

                        <>

                            <p className="td-personal-wide">

                                Detected: {config.framework}

                            </p>

                            {config.warnings?.map(warning => (

                                <p
                                    key={warning}
                                    className="td-personal-wide"
                                    role="status"
                                >
                                    {warning}
                                </p>

                            ))}

                            <label>
                                Runtime

                                <select
                                    value={config.runtime}
                                    required
                                    disabled={busy}
                                    onChange={e =>
                                        change("runtime",e.target.value)
                                    }
                                >
                                    <option value="">
                                        Select runtime
                                    </option>

                                    <option value="static">
                                        Static website
                                    </option>

                                    <option value="node">
                                        Node.js web service
                                    </option>

                                </select>
                            </label>

                            <label>
                                Build command

                                <input
                                    required
                                    disabled={busy}
                                    value={config.build}
                                    onChange={e =>
                                        change("build",e.target.value)
                                    }
                                />
                            </label>

                            {config.runtime === "static" && (

                                <label>
                                    Publish directory

                                    <input
                                        required
                                        disabled={busy}
                                        value={config.publish}
                                        onChange={e =>
                                            change("publish",e.target.value)
                                        }
                                    />
                                </label>

                            )}

                            {config.runtime === "node" && (

                                <label>
                                    Start command

                                    <input
                                        required
                                        disabled={busy}
                                        value={config.start}
                                        onChange={e =>
                                            change("start",e.target.value)
                                        }
                                    />
                                </label>

                            )}

                            <button
                                type="submit"
                                disabled={
                                    busy ||
                                    !connected ||
                                    !config.runtime
                                }
                            >
                                <Rocket size={16}/>
                                Register &amp; deploy
                            </button>

                        </>

                    )}

                </form>

            )}

            <details className="td-personal-panel">

                <summary>
                    <GitBranch size={18}/>
                    Project templates
                </summary>

                {templates.length ? (

                    <form onSubmit={generate}>

                        <label>
                            Template

                            <select
                                required
                                value={template}
                                disabled={busy}
                                onChange={e =>
                                    setTemplate(e.target.value)
                                }
                            >

                                <option value="">
                                    Select template
                                </option>

                                {templates.map(repo => (

                                    <option
                                        key={repo.id}
                                        value={repo.slug}
                                    >
                                        {repo.name}
                                    </option>

                                ))}

                            </select>

                        </label>

                        <label>
                            New repository name

                            <input
                                required
                                value={projectName}
                                disabled={busy}
                                onChange={e =>
                                    setProjectName(e.target.value)
                                }
                            />

                        </label>

                        <button disabled={busy}>
                            Generate private repository
                        </button>

                    </form>

                ) : (

                    <p>
                        Connect GitHub to discover your personal
                        template repositories.
                    </p>

                )}

            </details>

            <details className="td-personal-panel">

                <summary>
                    <Server size={18}/>
                    Connected provider services
                    {" "}({services.length})
                </summary>

                {catalogLoading && <p>Discovering services…</p>}

                {catalogError && (
                    <p role="alert">{catalogError}</p>
                )}

                <button
                    disabled={!connected || busy}
                    onClick={() => run(async () => {

                        setServices(
                            await call("provider_catalog")
                        );

                        setCatalogError("");
                    })}
                >
                    <RefreshCw size={15}/>
                    Refresh catalog
                </button>

                {services.map(service => (

                    <article
                        className="td-discovered-service"
                        key={service.id}
                    >

                        <strong>{service.name}</strong>

                        <small>
                            {service.type}
                            {" · "}
                            {service.branch || "No Git branch"}
                        </small>

                    </article>

                ))}

                <p>
                    Existing provider services are shown for discovery.
                    Deployment and deletion controls are available
                    for environments registered through TechDev.
                </p>

            </details>

        </section>
    );
}

