# Publishing to npm

The package is ready to publish as `@miroslavrov/liquid-glass` (scoped — publish rights
belong to the npm account `miroslavrov`; rename in `package.json` first if you want a
different scope).

```bash
npm login            # once, as the scope owner
npm pack --dry-run   # verify: 23 files, ~500 kB, src/ react/ types/ docs/RESEARCH.md
npm publish --access public
```

No build step exists or is needed: the engine is plain ESM JavaScript, the React bindings
use `React.createElement` instead of JSX, and TypeScript consumers get `types/index.d.ts`
plus `react/index.d.ts` automatically.

## Consuming it

Vanilla (any static host, no bundler):

```html
<script type="module">
  import { Glass, setBackdrop, autoInit } from 'https://unpkg.com/@miroslavrov/liquid-glass/src/index.js';
</script>
```

Bundler / Vite: `import { Glass } from '@miroslavrov/liquid-glass'`.

React / Next.js: `import { GlassBackdrop, GlassButton } from '@miroslavrov/liquid-glass/react'`.
The module starts with `'use client'`, so it works inside Next.js server-component trees
without extra configuration. React is a peer dependency — nothing else is installed.

## Versioning

Bump `version` in `package.json` per semver. Optical behaviour is measured, so any change to
the default look is a minor bump at minimum and should mention the measurement evidence in
the changelog/commit, same discipline as `NOTES.md`.
