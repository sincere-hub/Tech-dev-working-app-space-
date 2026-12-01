import { automaticQA } from "./automatic-qa.mjs";
import { loadTestResults } from "./test-results.mjs";
import { reviewWorkspace } from "./review-workspace.mjs";
import { handleAdvancedPipeline } from "./pipeline-advanced.mjs";
import { handlePipelineAction } from "./pipeline-actions.mjs";
import {
            loadBuildToolbox,
            executeBuildAction
        } from "./build-toolbox.mjs";
import { createClient } from "npm:@supabase/supabase-js@2";

import {
  accessibleRepositories,
  github as requestGitHub,
} from "./github-repositories.ts";

import { loadTestTarget } from "./repository-target.mjs";
import { loadBuildJobs } from "./build-jobs.mjs";

const LIMIT = 20;

const reviewHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info, x-region",
  "Cache-Control": "no-store",
};

function repositoryUrl(slug) {
  if (
    !/^[\w-]+\/[\w.-]+$/.test(slug) ||
    /\/\.{1,2}$/.test(slug)
  ) {
    throw new Error("Invalid review repository.");
  }

  return "https://github.com/" + slug;
}

export async function loadPullRequests(slug, token, github) {
  const repoUrl = repositoryUrl(slug);

  const pulls = await github(
    "/repos/" +
      slug +
      "/pulls?state=open&sort=updated&direction=desc&per_page=" +
      LIMIT,
    token
  );

  if (!Array.isArray(pulls)) {
    throw new Error("GitHub did not return pull requests.");
  }

  return pulls
    .filter(pr =>
      Number.isSafeInteger(pr?.number) && pr.number > 0
    )
    .map(pr => ({
      number: pr.number,
      title: pr.title,
      author: pr.user?.login || "",
      draft: Boolean(pr.draft),
      base: pr.base?.ref || "",
      url: repoUrl + "/pull/" + pr.number + "/files",
    }));
}

export async function searchRepositoryCode(
  slug,
  query,
  token,
  github
) {
  if (
    typeof query !== "string" ||
    query.trim().length < 2 ||
    query.trim().length > 100
  ) {
    throw new Error(
      "Enter a search term of 2–100 characters."
    );
  }

  const repoUrl = repositoryUrl(slug);

  const literal = query.trim().replace(/[\\"]/g, "\\$&");

  const search = new URLSearchParams({
    q: 'repo:' + slug + ' in:file "' + literal + '"',
    per_page: String(LIMIT),
  });

  const result = await github(
    "/search/code?" + search.toString(),
    token
  );

  if (!Array.isArray(result?.items)) {
    throw new Error("GitHub did not return code results.");
  }

  const blobPrefix =
    new URL(repoUrl).pathname.toLowerCase() + "/blob/";

  const matches = result.items.flatMap(item => {
    if (
      item?.repository?.full_name?.toLowerCase() !==
      slug.toLowerCase()
    ) {
      return [];
    }

    if (
      typeof item.path !== "string" ||
      !item.path ||
      typeof item.html_url !== "string"
    ) {
      return [];
    }

    let url;

    try {
      url = new URL(item.html_url);
    } catch {
      return [];
    }

    if (
      url.origin !== "https://github.com" ||
      url.username ||
      url.password ||
      !url.pathname.toLowerCase().startsWith(blobPrefix)
    ) {
      return [];
    }

    return [{
      path: item.path,
      url: url.href,
    }];
  });

  return {
    matches,
    more:
      Boolean(result.incomplete_results) ||
      Number(result.total_count) > result.items.length,
  };
}

/** @param {Request} req */
export async function handleReviewRequest(req) {
  if (req.method !== "POST") return null;

  let body;

  try {
    body = await req.clone().json();
  } catch {
    return null;
  }

  if (
    !body ||
    ![
      "code-review",
      "code-search",
      "pipeline-advanced",
      "pipeline-control",
      "test-target",
      "build-systems",
    ].includes(body.view)
  ) {
    return null;
  }

  const send = (status, value) =>
    Response.json(value, {
      status,
      headers: reviewHeaders,
    });

  const auth = req.headers.get("Authorization") || "";
  const jwt = /^Bearer (\S+)$/i.exec(auth)?.[1];

  if (!jwt) {
    return send(401, {
      error: "Sign in again.",
    });
  }

  try {
    const db = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_ANON_KEY") || "",
      {
        global: {
          headers: {
            Authorization: auth,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser(jwt);

    if (authError || !user) {
      return send(401, {
        error: "Sign in again.",
      });
    }

    const {
      data: employee,
      error,
    } = await db
      .from("employees")
      .select("role,is_banned")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      return send(503, {
        error: "Could not check workspace access.",
      });
    }

    if (!employee || employee.is_banned) {
      return send(403, {
        error: "Catalog access denied.",
      });
    }

    if (employee.role !== "admin") {
      const permission = await db.rpc(
        "td_can_request_staging"
      );

      if (
        permission.error ||
        permission.data !== true
      ) {
        return send(403, {
          error: "Catalog access denied.",
        });
      }
    }

    

        /* TD_RELEASE_FLAG_ENFORCEMENT_V1 */

        const flags = {

            "code-review":"code_review_workspace",
            "code-search":"code_review_workspace",
            "build-systems":"build_systems_workspace",
            "test-target":"testing_workspace",
            "pipeline-control":"cicd_workspace",
            "pipeline-advanced":"cicd_workspace"

        };

        const flagKey = flags[body.view];

        if (flagKey) {

            const feature = await db.rpc(
                "td_release_feature_enabled",
                {p_key:flagKey}
            );

            if (feature.error) {
                return send(503,{
                    error:"Feature availability could not be verified."
                });
            }

            if (feature.data !== true) {
                return send(403,{
                    error:"This feature is paused."
                });
            }
        }

        if (
            body.repo !== undefined &&
    
      typeof body.repo !== "string"
    ) {
      return send(400, {
        error: "Invalid repository selection.",
      });
    }

    if (
      body.view === "code-search" &&
      (
        typeof body.query !== "string" ||
        body.query.trim().length < 2 ||
        body.query.trim().length > 100
      )
    ) {
      return send(400, {
        error: "Enter a search term of 2–100 characters.",
      });
    }

    const {
      repositories,
      token,
    } = await accessibleRepositories();

    

    /* TD_INDEPENDENT_REPO_INVENTORY_V1 */

    if (
        body.view === "code-review" &&
        body.reviewAction === "inventory"
    ) {

        return send(200, {
            repositories,
            slug: repositories[0]?.slug || null,
            empty: repositories.length === 0
        });
    }

    const selected =
    
      body.repo === undefined
        ? repositories[0]
        : repositories.find(repo =>
            repo.slug.toLowerCase() ===
            body.repo.toLowerCase()
          );

    if (!selected) {
      if (body.repo !== undefined) {
        return send(404, {
          error: "Repository not available in the catalog.",
        });
      }

      return send(200, {
        repositories,
        empty: true,
        pulls: [],
        matches: [],
      });
    }

    try {
      

      /* TD_BUILD_TOOLBOX_V1 */

      

        /* TD_CI_EXECUTION_V1 */

        if (body.view === "pipeline-control") {

            const allowedRepo =
                (Deno.env.get("TD_CI_EXECUTION_REPO") || "")
                    .toLowerCase();

            const authorized =
                employee.role === "admin" &&
                allowedRepo === selected.slug.toLowerCase();

            if (
                body.pipelineAction !== "inspect" &&
                !authorized
            ) {

                return send(403, {
                    error: "Pipeline execution access denied."
                });
            }

            try {

                const result = await handlePipelineAction(
                    selected.slug,
                    token,
                    requestGitHub,
                    body,
                    authorized
                );

                return send(200, result);

            } catch (error) {

                return send(400, {
                    error: error.message ||
                        "Pipeline operation failed."
                });
            }
        }

        

        /* TD_CI_ADVANCED_V1 */

        if (body.view === "pipeline-advanced") {
            if (employee.role !== "admin") {
                return send(403, {
                    error: "Advanced CI/CD requires administrator access."
                });
            }

            try {
                const result = await handleAdvancedPipeline(
                    selected.slug,
                    token,
                    requestGitHub,
                    body,
                    employee
                );

                return send(200, result);

            } catch (error) {
                return send(400, {
                    error: error.message ||
                        "Advanced pipeline operation failed."
                });
            }
        }

        if (body.view === "build-systems") {
    
    

        const executionRepo =
            (Deno.env.get("TD_BUILD_EXECUTION_REPO") || "")
                .toLowerCase();

        const canExecute =
            employee.role === "admin" &&
            executionRepo === selected.slug.toLowerCase();

        if (body.buildAction) {

            if (body.buildAction === "inspect") {

                return send(200, await loadBuildToolbox(
                    selected.slug,
                    token,
                    requestGitHub,
                    canExecute
                ));
            }

            if (!canExecute) {
                return send(403, {
                    error: "Build execution is not enabled for your role or repository."
                });
            }

            try {

                const result = await executeBuildAction(
                    selected.slug,
                    token,
                    requestGitHub,
                    body
                );

                return send(200, result);

            } catch (error) {

                return send(400, {
                    error: error.message ||
                        "Build action failed."
                });
            }
        }
    
        const results = await loadBuildJobs(
          selected.slug,
          token,
          requestGitHub
        );

        return send(200, {
          slug: selected.slug,
          repositories,
          ...results,
        });
      }

      

        /* TD_AUTOMATED_TEST_RESULTS_V1 */

        if (
            body.view === "test-target" &&
            body.testAction === "results"
        ) {

            try {

                const target = await loadTestTarget(
                    selected.slug,
                    token,
                    requestGitHub
                );

                if (body.commit !== target.commit) {
                    return send(409, {
                        error: "Repository revision changed. Refresh the repository first."
                    });
                }

                const results = await loadTestResults(
                    selected.slug,
                    token,
                    requestGitHub,
                    target
                );

                return send(200, results);

            } catch(error) {

                return send(400, {
                    error: error.message ||
                        "Could not retrieve automated tests."
                });
            }
        }

        

        /* TD_AUTOMATIC_QA_V1 */

        if (
            body.view === "test-target" &&
            body.testAction === "inventory"
        ) {

            return send(200, {repositories});
        }

        if (
            body.view === "test-target" &&

            ["automatic-start","automatic-status"]
                .includes(body.testAction)
        ) {

            try {

                const target = await loadTestTarget(
                    selected.slug,
                    token,
                    requestGitHub
                );

                const result = await automaticQA(
                    selected.slug,
                    token,
                    requestGitHub,
                    body,
                    target
                );

                return send(200,result);

            } catch(error) {

                return send(400,{

                    error:error.message ||
                        "Automatic testing failed."

                });
            }
        }

        if (body.view === "test-target") {
    
    
        const target = await loadTestTarget(
          selected.slug,
          token,
          requestGitHub
        );

        return send(200, {
          slug: selected.slug,
          repositories,
          target,
        });
      }

      

        /* TD_REVIEW_WORKSPACE_V2 */

        if (
            body.view === "code-review" &&
            body.reviewAction
        ) {

            try {

                const result = await reviewWorkspace(
                    selected.slug,
                    token,
                    requestGitHub,
                    body
                );

                return send(200, {
                    slug: selected.slug,
                    repositories,
                    ...result
                });

            } catch (error) {

                return send(400, {
                    error: error.message ||
                        "Code workspace request failed."
                });
            }
        }

        if (body.view === "code-review") {
    
        const pulls = await loadPullRequests(
          selected.slug,
          token,
          requestGitHub
        );

        return send(200, {
          slug: selected.slug,
          repositories,
          pulls,
        });
      }

      const results = await searchRepositoryCode(
        selected.slug,
        body.query,
        token,
        requestGitHub
      );

      return send(200, {
        slug: selected.slug,
        repositories,
        ...results,
      });
    } catch (failure) {
      const status = Number(failure?.status);

      const detailError =
        status === 429 || status === 403
          ? "GitHub blocked this request. Check the app's repository permissions and API rate limits."
          : body.view === "build-systems"
          ? "Could not read build jobs. Check Actions: Read-only access for this installation."
          : body.view === "test-target"
          ? "Could not inspect this repository. Check Contents: Read-only access for this installation."
          : body.view === "code-review"
          ? "Could not read pull requests. Check Pull requests: Read-only access for this installation."
          : "GitHub code search is unavailable. Check Contents: Read-only access or use Search on GitHub.";

      return send(200, {
        slug: selected.slug,
        repositories,
        detailError,
      });
    }
  } catch {
    return send(502, {
      error:
        "Could not connect to GitHub. Check the three GitHub App secrets and installation access.",
    });
  }
}