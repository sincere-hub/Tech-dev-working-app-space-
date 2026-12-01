import fs from "node:fs";
import path from "node:path";
import {spawn, spawnSync} from "node:child_process";
import {createRequire} from "node:module";

const root = process.cwd();

const output = path.join(
    process.env.RUNNER_TEMP || root,
    "techdev-qa-report.json"
);

const findings = [];

let omitted = 0;
let server;
let browser;

function record(
    category, state, severity,
    title, location, evidence, recommendation
) {

    if (findings.length >= 180) {
        omitted++;
        return;
    }

    findings.push({
        category,
        state,
        severity,
        title: String(title).slice(0,250),
        location: String(location).slice(0,350),
        evidence: String(evidence).slice(0,600),
        recommendation: String(recommendation).slice(0,800)
    });
}

function command(program, args, timeout = 120000) {

    return spawnSync(program, args, {

        cwd: root,
        encoding: "utf8",
        timeout,
        maxBuffer: 8 * 1024 * 1024,

        env: {
            ...process.env,
            CI: "true",

            // Testing-only configuration.
            // Never use live company credentials.

            VITE_SUPABASE_URL: "http://127.0.0.1:4174",
            VITE_SUPABASE_ANON_KEY: "sb_publishable_qa_placeholder"
        }
    });
}

function save() {

    fs.writeFileSync(output, JSON.stringify({

        version: 1,
        repository: process.env.GITHUB_REPOSITORY,
        commit: process.env.GITHUB_SHA,
        generatedAt: new Date().toISOString(),

        findings,
        omitted,

        scope: [
            "Root-level npm projects",
            "Known dependency vulnerabilities",
            "Selected static security patterns",
            "Configured automated tests",
            "Production compilation",
            "Unauthenticated browser entry page",
            "Desktop, tablet and mobile layouts",
            "Automated accessibility checks"
        ],

        limitations: [
            "Authenticated workflows require dedicated test accounts and fixtures.",
            "Production database operations are not performed.",
            "External browser requests are blocked.",
            "Static security findings require human verification.",
            "A passed assessment does not guarantee complete security."
        ]

    }, null, 2));
}

async function assess() {

    const packageFile = path.join(root, "package.json");
    const lockFile = path.join(root, "package-lock.json");

    if (!fs.existsSync(packageFile)) {

        record(
            "Compatibility","skipped","info",
            "Unsupported project configuration",
            "Repository root",
            "No package.json found.",
            "Configure an assessment adapter for this project's language and build system."
        );

        return;
    }

    const pkg = JSON.parse(
        fs.readFileSync(packageFile,"utf8")
    );

    // 1. Dependency security.

    if (fs.existsSync(lockFile)) {

        const audit = command(
            "npm", ["audit","--json"], 90000
        );

        let report;

        try {
            report = JSON.parse(audit.stdout);
        } catch {}

        if (
            !report?.vulnerabilities ||
            report.error
        ) {

            record(
                "Dependency security","skipped","info",
                "Dependency audit unavailable",
                "package-lock.json",
                "npm did not return a valid vulnerability report.",
                "Verify registry access and lockfile integrity, then repeat the assessment."
            );

        } else {

            const vulnerabilities = Object.entries(
                report.vulnerabilities
            );

            if (!vulnerabilities.length) {

                record(
                    "Dependency security","pass","info",
                    "No known npm advisories detected",
                    "package-lock.json",
                    "The npm audit returned no vulnerable packages.",
                    "Continue monitoring dependency advisories."
                );
            }

            const severityRank = {
                critical: 4,
                high: 3,
                moderate: 2,
                low: 1
            };

            vulnerabilities.sort((a,b) =>
                (severityRank[b[1].severity] || 0) -
                (severityRank[a[1].severity] || 0)
            );

            for (const [name,issue] of vulnerabilities) {

                const advisory = (issue.via || [])
                    .filter(value => typeof value === "object")
                    .map(value => value.title)
                    .filter(Boolean)
                    .join("; ");

                const fix = issue.fixAvailable;

                const recommendation =
                    fix && typeof fix === "object"

                    ? "Review upgrading " + fix.name +
                      " to " + fix.version +
                      (fix.isSemVerMajor
                        ? ". This may be a breaking upgrade."
                        : ".") +
                      " Regenerate the lockfile and rerun tests."

                    : fix

                    ? "Review the available npm audit fix, apply the appropriate dependency update and rerun tests."

                    : "No automatic fix was reported. Investigate dependency replacement, upstream patches or compensating controls.";

                record(
                    "Dependency security","fail",
                    issue.severity || "moderate",

                    "Vulnerable package: " + name,

                    "package-lock.json",

                    advisory ||
                        "Affected version range: " +
                        (issue.range || "See npm advisory"),

                    recommendation
                );
            }
        }

    } else {

        record(
            "Dependency security","skipped","moderate",
            "No npm lockfile",
            "Repository root",
            "package-lock.json was not found.",
            "Commit a valid npm lockfile or configure the correct package-manager adapter."
        );
    }

    // 2. Static source inspection.

    const tracked = command(
        "git", ["ls-files","-z"], 30000
    );

    const candidates = (tracked.stdout || "")
        .split("\0")
        .filter(file =>

            /\.(js|jsx|ts|tsx|mjs|cjs)$/i.test(file) &&

            !/(^|\/)(node_modules|dist|build|coverage|td-backups)(\/|$)/.test(file) &&

            !file.startsWith("Scripts/automatic-qa")

        );

    const rules = [

        {
            pattern: /\bdangerouslySetInnerHTML\b/,
            title: "Potential unsafe HTML rendering",
            severity: "moderate",
            recommendation:
                "Verify that untrusted HTML is sanitized using a maintained sanitizer before rendering."
        },

        {
            pattern: /\beval\s*\(/,
            title: "Dynamic JavaScript evaluation",
            severity: "moderate",
            recommendation:
                "Replace dynamic evaluation with explicit parsing or a controlled set of permitted operations."
        },

        {
            pattern: /\bVITE_[A-Z0-9_]*(?:SERVICE_ROLE|PRIVATE_KEY|CLIENT_SECRET|SECRET_KEY)\b/,
            title: "Potential sensitive frontend configuration",
            severity: "high",
            recommendation:
                "Keep privileged credentials on the server. Vite variables may be exposed in the browser bundle."
        }

    ];

    let suspicious = 0;
    let inspected = 0;

    for (const file of candidates.slice(0,4000)) {

        const absolute = path.resolve(root,file);

        if (!absolute.startsWith(root + path.sep)) continue;

        try {

            const stat = fs.lstatSync(absolute);

            if (
                !stat.isFile() ||
                stat.size > 1024 * 1024
            ) continue;

            inspected++;

            const lines = fs.readFileSync(
                absolute,"utf8"
            ).split(/\r?\n/);

            for (let index=0;index<lines.length;index++) {

                for (const rule of rules) {

                    if (!rule.pattern.test(lines[index])) {
                        continue;
                    }

                    suspicious++;

                    record(
                        "Source security","review",
                        rule.severity,

                        rule.title,

                        file + ":" + (index+1),

                        "A security-sensitive code pattern was detected. Exploitability has not been established.",

                        rule.recommendation
                    );
                }
            }

        } catch {
            // Unreadable files are excluded.
        }
    }

    if (inspected && suspicious === 0) {

        record(
            "Source security","pass","info",
            "Selected security patterns not detected",
            "Tracked JavaScript and TypeScript files",
            inspected + " files inspected.",
            "Continue with deeper static analysis and authorization testing."
        );
    }

    if (
        !inspected ||
        inspected < candidates.length
    ) {

        record(
            "Source security","skipped","info",
            "Source scan coverage limitations",
            "Repository",
            inspected + " of " + candidates.length +
                " candidate files inspected.",
            "Review excluded and unsupported source files separately."
        );
    }

    // 3. Dependency installation.

    if (!fs.existsSync(lockFile)) return;

    const install = command(
        "npm", ["ci","--no-audit"], 240000
    );

    if (install.status !== 0) {

        record(
            "Build reliability","fail","high",
            "Dependency installation failed",
            "package.json / package-lock.json",
            "npm ci did not complete successfully.",
            "Check lockfile consistency, Node.js compatibility and dependency installation errors."
        );

        return;
    }

    record(
        "Build reliability","pass","info",
        "Locked dependency installation passed",
        "package-lock.json",
        "npm ci completed successfully.",
        "Maintain the committed lockfile."
    );

    // 4. Existing automated tests.

    if (pkg.scripts?.test) {

        const test = command("npm",["test"],180000);

        const emptyTests = /# tests\s+0\b/
            .test(test.stdout || "");

        record(

            "Functional tests",

            test.status !== 0
                ? "fail"
                : emptyTests ? "skipped" : "pass",

            test.status !== 0 ? "high" : "info",

            test.status !== 0
                ? "Configured test command failed"
                : emptyTests
                    ? "No test cases were executed"
                    : "Configured test command passed",

            "package.json → scripts.test",

            "npm test exit status: " +
                (test.status ?? "unavailable"),

            test.status !== 0
                ? "Run npm test locally, investigate failed assertions and correct the underlying behavior."
                : "Expand tests to cover critical user journeys and failure conditions."

        );

    } else {

        record(
            "Functional tests","skipped","moderate",
            "No automated test command configured",
            "package.json",
            "scripts.test is missing.",
            "Add unit and integration tests and configure the test script."
        );
    }

    // 5. Production build.

    if (!pkg.scripts?.build) {

        record(
            "Build reliability","skipped","moderate",
            "No production build command",
            "package.json",
            "scripts.build is missing.",
            "Configure the project's production compilation command."
        );

        return;
    }

    const build = command("npm",["run","build"],180000);

    record(
        "Build reliability",

        build.status === 0 ? "pass" : "fail",

        build.status === 0 ? "info" : "high",

        build.status === 0
            ? "Production compilation passed"
            : "Production compilation failed",

        "package.json → scripts.build",

        "Build exit status: " +
            (build.status ?? "unavailable"),

        build.status === 0
            ? "Retain compilation checks before release."
            : "Run npm run build locally and correct compilation errors before deployment."
    );

    if (build.status !== 0) return;

    // 6. Temporary browser environment.

    const vite = path.join(
        root,"node_modules","vite","bin","vite.js"
    );

    if (
        !fs.existsSync(vite) ||
        !fs.existsSync(path.join(root,"dist","index.html"))
    ) {

        record(
            "Browser testing","skipped","info",
            "Unsupported preview output",
            "Build output",
            "A Vite dist/index.html build was not detected.",
            "Configure a preview adapter for this framework."
        );

        return;
    }

    const require = createRequire(
        path.join(root,"package.json")
    );

    let chromium;

    try {
        chromium = require("playwright").chromium;
    } catch {

        record(
            "Browser testing","skipped","moderate",
            "Playwright is unavailable",
            "Development dependencies",
            "Playwright could not be loaded.",
            "Add Playwright to the project's testing dependencies."
        );

        return;
    }

    const browserInstall = command(
        "npx",
        ["--no-install","playwright","install","--with-deps","chromium"],
        240000
    );

    if (browserInstall.status !== 0) {

        record(
            "Browser testing","skipped","info",
            "Browser installation failed",
            "Chromium",
            "The test browser could not be installed.",
            "Verify Playwright runner dependencies."
        );

        return;
    }

    const previewOrigin = "http://127.0.0.1:4173";

    server = spawn(

        process.execPath,

        [
            vite,"preview",
            "--host","127.0.0.1",
            "--port","4173",
            "--strictPort"
        ],

        {
            cwd:root,
            stdio:"ignore"
        }
    );

    let ready = false;

    for (let attempt=0;attempt<30;attempt++) {

        try {

            const response = await fetch(previewOrigin,{
                signal:AbortSignal.timeout(1000)
            });

            if (response.ok) {
                ready = true;
                break;
            }

        } catch {}

        await new Promise(resolve=>setTimeout(resolve,1000));
    }

    if (!ready) {

        record(
            "Browser testing","fail","high",
            "Temporary application server failed",
            "Local preview",
            "The compiled application did not become available.",
            "Verify the preview command and production build output."
        );

        return;
    }

    browser = await chromium.launch({headless:true});

    // Accessibility tooling is installed outside the app.

    const tools = path.join(
        process.env.RUNNER_TEMP || root,
        "qa-tools"
    );

    const axeInstall = command(
        "npm",
        [
            "install","--prefix",tools,
            "--no-save","--no-package-lock",
            "--ignore-scripts","--no-audit",
            "axe-core@4"
        ],
        90000
    );

    let axePath;

    if (axeInstall.status === 0) {

        axePath = path.join(
            tools,"node_modules","axe-core","axe.min.js"
        );
    }

    const devices = [

        {name:"Desktop",width:1440,height:900},
        {name:"Laptop",width:1280,height:800},
        {name:"Tablet",width:768,height:1024},
        {name:"Mobile",width:390,height:844},
        {name:"Small mobile",width:320,height:640}

    ];

    for (const device of devices) {

        let context;

        const location =
            "/ · " + device.name +
            " (" + device.width + " × " + device.height + ")";

        try {

            context = await browser.newContext({

                viewport: {
                    width:device.width,
                    height:device.height
                },

                serviceWorkers:"block",

                isMobile:device.width<=390,
                hasTouch:device.width<=768

            });

            // Block external requests so the assessment
            // cannot modify production services.

            await context.route("**/*",route=>{

                const url = new URL(route.request().url());

                const readOnly =
                    ["GET","HEAD"].includes(route.request().method());

                return url.origin === previewOrigin && readOnly

                    ? route.continue()

                    : route.abort();
            });

            await context.routeWebSocket(
                "**/*",socket=>socket.close()
            );

            const page = await context.newPage();

            let errors = 0;
            let requestErrors = 0;

            page.on("pageerror",()=>errors++);

            page.on("response",response=>{

                if (
                    response.url().startsWith(previewOrigin + "/") &&
                    response.status() >= 400
                ) requestErrors++;
            });

            const started = Date.now();

            const response = await page.goto(previewOrigin,{

                waitUntil:"domcontentloaded",
                timeout:20000

            });

            const elapsed = Date.now()-started;

            await page.waitForTimeout(1000);

            const metrics = await page.evaluate(()=>({

                overflow:Math.max(
                    0,
                    document.documentElement.scrollWidth -
                    document.documentElement.clientWidth
                ),

                text:document.body?.innerText?.trim().length || 0,

                title:document.title

            }));

            record(
                "Browser reliability",

                response?.ok() && metrics.text > 0
                    ? "pass" : "fail",

                response?.ok() && metrics.text > 0
                    ? "info" : "high",

                "Application entry-page rendering",

                location,

                "HTTP " + (response?.status() || "unknown") +
                    " · Visible text length: " + metrics.text,

                "Verify the initial application screen renders meaningful content."
            );

            record(
                "Responsiveness",

                metrics.overflow > 2 ? "fail" : "pass",

                metrics.overflow > 2 ? "moderate" : "info",

                "Horizontal overflow inspection",

                location,

                "Overflow: " + metrics.overflow + "px.",

                metrics.overflow > 2
                    ? "Inspect fixed-width elements, responsive breakpoints and flex/grid minimum widths."
                    : "Maintain responsive sizing at this viewport."
            );

            record(
                "Browser reliability",

                errors || requestErrors ? "fail" : "pass",

                errors || requestErrors ? "high" : "info",

                "Runtime errors and local HTTP failures",

                location,

                errors + " JavaScript errors; " +
                    requestErrors + " local HTTP errors.",

                errors || requestErrors
                    ? "Inspect browser developer tools and fix failing components or missing local assets."
                    : "Maintain runtime error monitoring."
            );

            record(
                "Performance",

                elapsed > 3000 ? "review" : "pass",

                elapsed > 3000 ? "moderate" : "info",

                "Local initial-load measurement",

                location,

                elapsed + "ms to DOMContentLoaded in this test environment.",

                elapsed > 3000
                    ? "Review bundle size, render-blocking scripts and initial loading work."
                    : "Continue measuring performance on real devices and networks."
            );

            if (axePath && fs.existsSync(axePath)) {

                await page.addScriptTag({path:axePath});

                const result = await page.evaluate(async()=>{

                    const scan = await window.axe.run();

                    return {

                        passes:scan.passes.length,

                        violations:scan.violations.map(item=>({

                            id:item.id,
                            impact:item.impact,
                            description:item.description,
                            help:item.help,
                            helpUrl:item.helpUrl,
                            count:item.nodes.length

                        }))

                    };
                });

                if (!result.violations.length) {

                    record(
                        "Accessibility","pass","info",
                        "No axe violations detected",
                        location,
                        result.passes + " axe rules passed.",
                        "Continue manual keyboard and screen-reader testing."
                    );
                }

                for (const issue of result.violations) {

                    record(
                        "Accessibility","fail",

                        issue.impact === "critical"
                            ? "high" : "moderate",

                        issue.help,

                        location,

                        issue.count + " affected elements. Rule: " + issue.id,

                        issue.description + " Guidance: " + issue.helpUrl
                    );
                }
            }

        } catch {

            record(
                "Browser testing","skipped","info",
                "Device assessment interrupted",
                location,
                "The browser assessment could not complete.",
                "Inspect the local application and browser configuration."
            );

        } finally {

            await context?.close().catch(()=>{});
        }
    }

    if (!axePath) {

        record(
            "Accessibility","skipped","info",
            "Accessibility scanner unavailable",
            "axe-core",
            "The accessibility tooling could not be installed.",
            "Verify the scanner installation and repeat testing."
        );
    }

    record(
        "Authenticated functionality","skipped","info",
        "Authenticated workflows not exercised",
        "Sign-in, employee operations and database permissions",
        "No isolated test account or test database was provided.",
        "Configure dedicated test fixtures and a separate test database for end-to-end testing."
    );
}

try {

    await assess();

} catch {

    record(
        "Assessment engine","skipped","info",
        "Assessment interrupted",
        "Automatic QA",
        "One or more assessment stages could not complete.",
        "Review the runner logs and retry after resolving the execution problem."
    );

} finally {

    await browser?.close().catch(()=>{});

    if (server) server.kill();

    save();
}
