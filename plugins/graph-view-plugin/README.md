# Ontology Graph View

The Graph View plugin lets you explore an ontology as an interactive graph in OntoCode.

## What you can do

- View classes, individuals, properties, and their relationships.
- Scroll through every class of a large ontology in the Outline view, each class a dot joined to its parent.
- Switch between network, VOWL, and hierarchy views, with several layouts.
- Search for nodes and explore the class hierarchy.
- Export the view as PNG, SVG, WebVOWL JSON, or Turtle.

Open a project in OntoCode and select the Graph view. The plugin retrieves ontology data from the editor service, so the project and its backend must be available.

## Development

From this directory:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

See the [contribution guide](../../CONTRIBUTING.md) for the development setup and pull request process.
