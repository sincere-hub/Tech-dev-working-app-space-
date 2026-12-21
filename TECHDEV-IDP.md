# TechDev Internal Developer Platform

Open **Internal Developer Platform** in the Workspace menu. The existing application access gate and Supabase RLS still control who can open the module and change records.

- **Service catalog:** Register/edit as an admin, or inspect and import repos visible to the connected GitHub installation. Imported settings and existing services are shown before a save. The last-deployed column uses provider timestamps, not ordinary row updates.
- **Self-service environments:** Request preview/staging, approve, provision, check status, redeploy supported Render previews, or tear down an environment with confirmation. Render support is for static previews; APIs/workers require a compatible webhook. Production provisioning is not enabled. Deploy history is read-only and contains deployment metadata, not raw logs or secret values. Review raw logs and manage secrets in the provider dashboard.
- **Scaffolding:** Four runnable local starters are available. The GitHub action creates a private repository in an approved template’s organization, then registers the service. Admin metadata is saved via the existing Catalog RPC; any partial metadata failure is shown and the resulting service can be edited. Usage counts are shown only where the current account can read recorded GitHub template usage. Local ZIP usage is not tracked.

## Deploy

1. Verify the existing IDP Supabase tables/RPCs, RLS, and Vault setup on a test project. This patch uses the existing IDP database setup; it does not provision a blank database.
2. After linking the CLI to the intended project, deploy both Edge functions:
   `supabase functions deploy idp-repositories` and `supabase functions deploy idp-environments`.
3. Deploy the frontend. In the module, use **Provider connections** to test the intended environment provider. Then verify GitHub inventory, a disposable repository import, and an approved preview on a test project.

Keep GitHub and Render credentials in Supabase function secrets or the existing Vault-backed provider flow. Refreshing GitHub inventory does not connect a Render workspace; admins must use **Connect existing Render workspace** or save and test a provider explicitly.

Run `npm test && npm run build` before deploying.

## Durable Scaffolding workflow

Use the Scaffolding list to choose any of the four starters. The inspector has
separate configuration, file/config preview, and job progress steps.

- **Local starter files only** generates the ZIP in the browser. It creates
  no GitHub resources or catalog records and is not tracked server-side.
- **Generate locally and register service** records the service in TechDev.
  Download and publish the generated files separately if you need a repo.
- **Create private GitHub repo and register** requires an approved, private
  GitHub template from the connected installation. GitHub copies that
  template's default branch into a new private repo in the same org. Local
  generated files, local port/health overrides, and local CI are not pushed.
- A repo that exists after registration fails is never automatically deleted.
  **Retry registration** acts on its confirmed repository. Recent jobs are
  scoped to the signed-in actor; unresolved timeouts require checking the
  provider/catalog, not starting a second creation.

The API uses the `idp-scaffolds/templates` and `idp-scaffolds/scaffolds`
routes under Supabase Functions. Server execution requires admin permission;
local generation doesn't. The migration adds restricted job/attempt tables and
service-only transition functions. Audit records contain actor, template, slug,
operation, outcome, and timestamp, not credentials. Built-in download usage is
not tracked.

Validate on staging: apply the migration
`20261221041000_td_idp_scaffold_jobs.sql` using your normal reviewed migration
workflow, then deploy `idp-repositories` and `idp-scaffolds`, then the frontend.
If this is the first IDP deployment, complete the existing setup above also.
Do not deploy this migration to a project that does not already have the
TechDev IDP catalog, authorization RPCs, and RLS installed.
