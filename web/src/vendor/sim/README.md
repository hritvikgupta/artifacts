# Sim's workflow canvas

Copied from https://github.com/simstudioai/sim at commit 50dd74c0 (Apache-2.0, see LICENSE and NOTICE):
`packages/workflow-renderer`, and the files of `packages/emcn`, `packages/utils` and
`packages/workflow-types` it imports. The files are unchanged, each at its path under the package's `src`.

Three files here are ours, because Sim's own pull in its whole app: `emcn/index.ts`,
`emcn/icons/index.ts` and `emcn/components/modal/modal.tsx`. The colours the cards read
(`--surface-2`, `--text-primary`, …) are set in `web/src/components/space/workflow/sim-theme.css`.
