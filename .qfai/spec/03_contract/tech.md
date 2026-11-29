# Technology

## Stack

| Component | Choice |
| --- | --- |
| Runtime | Node.js 20.x from 20.19.0, 22.x from 22.13.0, or 24.0.0 and later (`packages/qfai/package.json#engines`) |
| Platform | Linux and Windows; CI runs the suite on Linux and a Windows parity subset |
| Surface | `cli` |
| CI | GitHub Actions (`.github/workflows/`) |
| Language | TypeScript 6 (`^6.0.3`), compiled to ESM and CommonJS |
| Package manager | pnpm (root `package.json#packageManager`) |
| Build tool | tsup 8 (`^8.3.5`) |
| Test runner | Vitest 4 (`^4.1.11`), seven projects in `packages/qfai/vitest.workspace.ts`: `core`, `unit`, `validators`, `cli` and `scripts` each run the `tests/` directory of the same name; `integration` also runs `tests/skill/` and `tests/codex/`; `e2e` also runs `tests/assets/` |
| Lint / format | ESLint 10 and Prettier 3 |
| CSS framework | None (the product interface is a terminal) |
| Component catalogue | None (the product interface is a terminal) |

## Architecture

```mermaid
flowchart TD
  CLI --> Core
  CLI --> Shared
  Migration --> Core
  Migration --> Shared
  Core --> Shared
```

| Layer | Responsibility | Depends on |
| --- | --- | --- |
| CLI | The commands: each parses its arguments and composes Core | Core, Shared |
| Migration | The 1.x to 2.x migration steps, which the migration skill calls as a library function | Core, Shared |
| Core | Reads, validates and reports on the story tree and its contracts; also the library surface | Shared |
| Shared | Small helpers: text, bundled assets and bounded reads | - |

## Dependencies

- `yaml`
  - Parses the configuration and every contract stub the validators read.
- `fast-glob`
  - Finds the files every scan walks.
- `jsdom`
  - Gives the diagram lane a DOM to render Mermaid in, to check each diagram parses.
  - Parses the HTML, Vue and Svelte UI source the plain-text check reads.
- `micromark`
  - Locate inline link destinations in spec prose for the glossary check.
- `micromark-extension-gfm-table`
  - Keep the glossary check's link reading inside one GFM table cell.
- `typescript`
  - Optional and the adopter's own: qfai does not install it.
  - Parses the `.tsx` and `.jsx` UI source the plain-text check reads. It is resolved from the project root and loaded only when such a file is selected, so it runs code from the adopter's `node_modules`.

## Standard commands (copy-paste)

- Install: `pnpm install --frozen-lockfile`
- Format: `pnpm format:check`
- Test: `pnpm -C packages/qfai test`
- Lint: `pnpm lint`
- Typecheck: `pnpm check-types`
- Build: `pnpm build`
- Skeleton: `qfai` -> `node scripts/smoke-qfai-cli.mjs`
- Validate: `pnpm build && node packages/qfai/dist/cli/index.mjs validate --profile full --fail-on error --root .`
- Pack / distribution: `pnpm verify:pack`
