# Contributing to OntoCode

Thanks for your interest in OntoCode. You can help by reporting bugs, improving documentation, or contributing code.

## Before you start

Small fixes, such as typos and clear bugs, are welcome as pull requests. For larger changes, please open an issue titled **Request to contribute** and describe what you plan to do. Wait for maintainer approval before starting; unsolicited large pull requests may be deferred. If issues are disabled, email the maintainers instead.

If you need collaborator access, mention that in your request. You don't need write access to contribute through a fork.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Keep the change focused and follow the surrounding code style.
3. Add tests for new features or bug fixes, and update relevant documentation.
4. Run the checks for the parts you changed.
5. Open a pull request against `main`. Describe the change, why it's needed, and how you tested it.

Please respond to review comments. A maintainer will merge the pull request when it's ready.

## Running tests

The [README](README.md#local-development-setup) covers the backend and webview setup. For example, to test the editor and its shared dependencies:

```bash
mvn -pl ontology-editor -am test
```

The Tests workflow covers the shared modules, reasoner worker, plugin service, and webview. If your change affects the editor, auth, SWRL, or gateway, run the relevant module tests locally too.

## Working on the VS Code extension

You'll need Node.js 26 LTS, npm, and VS Code. Backend services are optional for UI testing.

Install dependencies and run the webview checks:

```bash
cd ontology-vscode-extension
npm ci
cd webview-src
npm ci
npm run typecheck
npm test
```

Some webview tests import plugins. If dependencies are missing, install them in `plugins/change-assistant-plugin`, `plugins/graph-view-plugin`, `plugins/sparql-query-plugin`, and `plugins/swrl-editor-plugin` with `npm ci`.

To build the extension, return to `ontology-vscode-extension` and run:

```bash
npm run build-webview
npm run compile
```

Use `build-webview` for the extension: the webview's plain `npm run build` is for the standalone web app and uses different asset paths. For Electron, run `npm run build:electron` from `webview-src`.

For UI development, `npm run dev-webview` starts the Vite server. After changing the webview used by the extension, rebuild it and reload the Extension Development Host. You can configure the backend URL in `webview-src/.env`.

Other extension commands include `npm run lint`, `npm run bundle:all`, and `npm run package`.

## Reporting issues

For bugs and feature requests, use GitHub Issues or **Help > Report Issue** in the app. Include enough detail to reproduce a bug, including the affected component and any relevant error messages.

Please don't report security vulnerabilities in public issues. Follow the private reporting instructions in [SECURITY.md](SECURITY.md).
