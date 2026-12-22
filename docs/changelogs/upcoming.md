# Upcoming changelog

## Internal

- Locked development dependencies move to versions without known security
  advisories. Only `pnpm-lock.yaml` changes, within the ranges `package.json`
  already declares: `vitest` 4.1.12, `vite` 7.3.8, `cross-spawn` 7.1.2,
  `js-yaml` 4.3.3, `markdown-it` 14.3.3, `postcss` 8.5.35, `nanoid` 3.3.20 and
  `brace-expansion` 1.1.22 and 5.1.4 among them. `pnpm audit` goes from 54
  advisories (2 critical) to 4 (none critical or high). The 4 left are in
  `semver`, `minimatch` and `esbuild`, held by `peggy`, `typedoc` and `vite`.
  The published package's own dependencies had no advisories and are unchanged.
- Add a `LICENSE` file with the MIT text. `package.json` already declared MIT, but
  neither the repository nor the published package contained the licence itself.
