# Account-free OntoCode demo

This sandbox serves a docs-style page at `/try/`. Each step explains a feature, then opens the real OntoCode editor right under the text on a private, preloaded copy of a small research-publications example (papers, authors, institutions, journals). Visitors do not enter an email address or password. The demo provisions a temporary identity in its own OntoCode stack, which keeps normal project authorization in effect. Changes last for a 30-minute session. **Start over** at the top of the page prepares a fresh copy.

## Run locally

Use Docker Compose 2.24.4 or later on a Docker host. From the repository root, prepare a separate environment file using the [existing example](../../.env.example). Set a database password and JWT secret unique to this sandbox. Use the normal OntoCode image registry and release version for your build. Keep local secrets outside source control.

```sh
docker compose --env-file .env.demo -f docker-compose.yml -f docker-compose.demo.yml up --build
```

Open [http://localhost:3010/try/](http://localhost:3010/try/).

For a one-guest preview, append `-f docker-compose.demo-small.yml` before `up` in the command above. The container memory limits total 3 GiB. The smaller editor gives SPARQL work a larger share of its existing admission budget so the SHACL Health report can fit; the overall memory and pressure guards still apply. Image builds consume additional host memory.

## How the page works

- The page is plain files in [page/](page/). Pressing **Try it** in any step starts one private session; the editor opens in a frame on the matching tab (`?demoTab=CodeView`, `Graph`, `SWRL`, `Entities`). Only one frame is live at a time.
- Merge, Ontology import and SHACL open the editor on **Entities**. The step tells the visitor which menu or button to use. A small second file, [conference-venues.owl](conference-venues.owl), is offered for download for the merge and import steps.
- Reasoner is shown as a note. The demo stack has no reasoner service yet.
- SHACL is on in the demo editor (`ONTOCODE_HEALTH_SHACLTRIAL`). The example file carries one rule ([paper-shape.ttl](paper-shape.ttl)) and one planted issue: Paper14 has no year. The image build fails if that is not exactly one issue ([DemoHealthReport.java](DemoHealthReport.java)).
- The frames are same-origin. [security-headers.conf](security-headers.conf) allows framing from the same site only; the regular web app still refuses framing.

## Demo limits

- A single uploaded or merged file may be up to 1 MiB. The same size limit applies after decompression.
- A saved ontology or draft may contain up to 10,000 asserted triples. The store checks the resulting graph before committing it. The merge tool also checks the resulting ontology before saving the merged file.
- Guest file storage and concurrent requests are bounded (12 sessions at most). Large-file chunk uploads and raw SPARQL updates are disabled. SPARQL reads and ordinary ontology edits are available.
- The sandbox permits 30 editing requests per browser in a rolling hour. Read-only requests and undo do not consume the limit; redo and publishing a draft do. A request reserves its place before it reaches the editor, so a failed edit can also consume a place. A retried request with the same operation ID is rejected without applying or charging it again.
- The edit counter is stored in the sandbox PostgreSQL database and the browser has a separate, seven-day visitor cookie. **Start over** and restarting the seed service do not reset it. Anonymous visitors can clear cookies, so this is not a strong identity check: a separate shared limit of 600 editing requests per hour and the existing start and API rate limits bound aggregate abuse. These shared limits can affect multiple visitors at once.
- When a same-host visitor reaches an edit or shared capacity limit, a dialog offers the regular app's sign-up and sign-in links. Visitors can continue reading and exploring the demo. The dedicated-host demo omits those links because its login routes do not lead to the regular app.
- The demo disables automatic migration of legacy SWRL rules and rejects unclassified write requests. This keeps read operations from making unmetered ontology changes; normal deployments retain their existing migration behavior.

The demo builds its quota-enabled Fuseki image on top of the published OntoCode Fuseki image. Set `DEMO_FUSEKI_BASE_IMAGE=ontocode-fuseki:6.1.0` in your local environment file to reuse an existing local build of the same version.

This override publishes only a loopback web port and uses a dedicated Compose project and separate data volumes. Keep that project name distinct from any regular OntoCode install. For a dedicated HTTPS hostname, set `DEMO_ORIGIN` to that origin before building. Keep the database and gateway on the private network: the gateway trusts forwarded host and scheme headers supplied by the sandbox proxy. Use a disposable host or volume lifecycle for public demos. The process expires and cleans up live sessions, while a service restart loses the in-memory session registry.

## Same-host deployment

To serve the demo under the signed-in web app's `/try/` path, set `DEMO_ORIGIN` to the public web origin and `DEMO_EDITOR_PREFIX=/try/editor` in the sandbox environment file. Rebuild the sandbox web image and recreate both the sandbox web and seed containers together so their editor prefix and storage mode agree. The guest cookie is scoped to `/try/` and the editor uses separate browser storage.

The regular web container needs access to the sandbox network and the proxy configuration in [main-web-nginx.conf](main-web-nginx.conf). Add [docker-compose.demo-web-proxy.yml](../../docker-compose.demo-web-proxy.yml) to the regular web deployment's existing Compose files. Set `DEMO_NETWORK` if the sandbox network is not named `ontocode-playground_ontology-net`, and set `DEMO_MAIN_NGINX_CONFIG` to the absolute configuration path if the sandbox has a separate source directory. Recreate only the regular `webapp` service after verifying the sandbox is healthy. This override replaces the regular web nginx configuration, so keep its normal routes and security headers in sync with the deployed web image. Removing the override and recreating `webapp` rolls the proxy back.

Run the page and provisioning checks with Node.js 22:

```sh
cd examples/ontology-demo-sandbox
npm ci
cd ../..
node --test examples/ontology-demo-sandbox/server.test.mjs
node --test examples/ontology-demo-sandbox/edit-routes.test.mjs
```

The quota database test needs `TEST_QUOTA_POSTGRES_URL` pointing to a disposable PostgreSQL database. The isolated proxy and quota integration tests require local `postgres:19`, `ontocode-sandbox-demo:local` and `ontocode-sandbox-web:local` images; run them with `RUN_DEMO_NGINX_TEST=true node --test examples/ontology-demo-sandbox/nginx-quota.test.mjs examples/ontology-demo-sandbox/quota-integration.test.mjs`.
