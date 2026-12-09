# Account-free OntoCode demo

This sandbox serves a docs-style page at `/try/`. Each step explains a feature, then opens the real OntoCode editor right under the text on a private, preloaded copy of a small research-publications example (papers, authors, institutions, journals). Visitors do not enter an email address or password. The demo provisions a temporary identity in its own OntoCode stack, which keeps normal project authorization in effect. Changes last for a 30-minute session. **Start over** at the top of the page prepares a fresh copy.

## Run locally

Use Docker Compose 2.24.4 or later on a Docker host. From the repository root, prepare a separate environment file using the [existing example](../../.env.example). Set a database password and JWT secret unique to this sandbox. Use the normal OntoCode image registry and release version for your build. Keep local secrets outside source control.

```sh
docker compose --env-file .env.demo -f docker-compose.yml -f docker-compose.demo.yml up --build
```

Open [http://localhost:3010/try/](http://localhost:3010/try/).

For a one-guest preview, append `-f docker-compose.demo-small.yml` before `up` in the command above. The container memory limits total 3 GiB. Image builds consume additional host memory.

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

The demo builds its quota-enabled Fuseki image on top of the published OntoCode Fuseki image. Set `DEMO_FUSEKI_BASE_IMAGE=ontocode-fuseki:6.1.0` in your local environment file to reuse an existing local build of the same version.

This override publishes only a loopback web port and uses a dedicated Compose project and separate data volumes. Keep that project name distinct from any regular OntoCode install. For hosted review, use a dedicated HTTPS hostname and set `DEMO_ORIGIN` to that origin before building. Link to it from the main web app. The demo editor and its lesson page share browser storage, so keep their origin separate from the signed-in OntoCode app. Keep the database and gateway on the private network. Use a disposable host or volume lifecycle for public demos. The process expires and cleans up live sessions, while a service restart loses the in-memory session registry.

Run the page and provisioning checks with Node.js 22:

```sh
node --test examples/ontology-demo-sandbox/server.test.mjs
```
