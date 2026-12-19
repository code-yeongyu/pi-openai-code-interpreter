# Contributing to pi-openai-code-interpreter

Keep changes small, targeted, and tested.

Before opening a PR, use Node.js 22.19+ and Bun 1.5.0:

```bash
npm ci --ignore-scripts
npm run check
npm test
npm pack --dry-run --ignore-scripts
```

`check` runs TypeScript 7.1.2, Bun's native type-aware lint and format checks, and `test:lint` in a temporary project. The fixtures check the original Biome policy's four errors, four exceptions, recommended-rule examples and TypeScript file scope. Use `npm run lint:fix` for automatic fixes.

Keep both lockfiles when changing dependencies. CI also runs `bun install --frozen-lockfile --ignore-scripts`. The extension ships as TypeScript; check that the package includes `src/index.ts` and the documentation and license files, not tests or development tooling. The pack check does not publish a release.

If behavior changes, update `README.md`, `CHANGELOG.md`, and tests.

Tests follow `#given X #when Y #then Z` naming with `// given / // when / // then` body comments.

Do not use `any`, `@ts-ignore`, or `@ts-expect-error`. Validate and narrow unknown data at boundaries.
