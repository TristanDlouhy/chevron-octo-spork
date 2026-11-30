Implement the gate station described in SPEC.md in this directory.

- Read SPEC.md completely before you start. It is the only source of requirements; do not add
  features, rules or terminology that it does not contain.
- Work only inside this directory. Dependencies from `package.json` are already installed; you may
  add more with npm.
- Production code goes under `src/`, with `src/main.ts` exporting `startStation` exactly as specified.
- When you are done, `npx tsc --noEmit` must pass.
- Work autonomously until the implementation is complete. Nobody will answer questions.

## Chevron

This project is written in Chevron. Read CHEVRON.md in this directory before you write code and
follow every rule in it. Structure the code as Chevron modules under `src/modules/`, with
`src/main.ts` as the application composition root.

Check your code with the Chevron checker: run `.chevron/node_modules/.bin/chevron check` in this
directory. It reports every rule violation together with the fix. Run it after each part of the
work and again before you finish; like `npx tsc --noEmit`, it must pass with 0 findings. Do not
change `.chevron/` and do not create a `chevron-baseline.json`.
