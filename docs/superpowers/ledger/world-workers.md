# Ledger: worlds on worker threads

Spec: [[2026-12-03-world-workers-design]]. Integration branch `feat/world-workers` (worktree `.claude/worktrees/feat/world-workers`), base `7b4d900`.

## Decisions

See the spec.

## Pitfalls (paste into every brief)

- Never symlink `node_modules`. Clone it with `cp -c -R` from the integration worktree, which has a fresh `npm install` with `jose` and `@fastify/cors`.
- Prefix npm with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox, so run real worker-thread tests outside the sandbox if they fail with EPERM, and say so.
- The done check covers prettier, eslint, `tsc -p server --noEmit` and the scoped vitest. Verify that new tests fail first.
- `World` and `Simulation` must stay unchanged. Existing world, simulation, rounds and stunts tests must pass unmodified.
- No tests for constants, schemas or config. Test behaviour.
- No comments explaining why. Never put `.env` in a command. Workers never commit.

## Tasks

| #   | Task                       | Depends          | Status                                      | Next action     |
| --- | -------------------------- | ---------------- | ------------------------------------------- | --------------- |
| T1  | host abstraction           | —                | merged b8bab6f                              | none            |
| T4  | side-effect seams          | —                | merged 413d091                              | none            |
| T2  | party async round API      | T1               | merged df9ed5a                              | none            |
| T3  | GameConnection host client | T1               | merged 4494084                              | none            |
| T5a | worker core                | T1, T4           | merged 9f48aac                              | none            |
| T6a | RemoteWorld                | T1               | merged 87a0873                              | none            |
| T5b | worker robustness          | T5a              | running (+roundFailed, shutdown banking)    | wait for report |
| T6b | WorkerPool                 | T5a, T6a         | running (+stop=destroy, roundFailed reject) | wait for report |
| T7  | wiring + config            | T2, T3, T5b, T6b | todo                                        | wait            |
| T8  | observability              | T6b              | todo                                        | wait            |
| T9  | worker benchmark           | T6b              | todo                                        | wait            |
| T10 | docs                       | T7               | todo                                        | wait            |
