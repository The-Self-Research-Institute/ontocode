# OntoCode Webview

This React and Vite application provides the OntoCode editor for the web, VS Code extension, and desktop app.

## Development

Use Node.js 26 LTS. From this directory:

```bash
npm ci
npm run dev
```

The Vite server runs on port 3001. Its API proxy defaults to `http://localhost:80`; set `VITE_API_PROXY_TARGET` in a local environment file to use another backend. Do not commit credentials.

## Checks and builds

```bash
npm run typecheck
npm test
npm run build
```

`build` is for the standalone web app. Use `npm run build:vscode` for the VS Code extension or `npm run build:electron` for the desktop app; those builds use relative asset paths.

See the [project README](../../README.md) for backend setup and the [contribution guide](../../CONTRIBUTING.md) for extension development.
