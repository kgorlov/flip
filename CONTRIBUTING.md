# Contributing

## Daily Workflow

1. Sync `master` before starting work.

   ```bash
   git checkout master
   git pull --ff-only
   ```

2. Create a short-lived branch.

   ```bash
   git checkout -b feature/short-description
   ```

3. Keep commits focused and use clear messages.

4. Before opening a pull request, run:

   ```bash
   npm run typecheck
   npm run test
   npm run build
   ```

5. Open a pull request into `master` and ask the other collaborator to review it.

## Branch Names

Use one of these prefixes:

- `feature/` for new behavior
- `fix/` for bug fixes
- `docs/` for documentation
- `chore/` for maintenance

## Merge Rules

- Prefer pull requests over direct pushes to `master`.
- Keep PRs small enough to review in one sitting.
- Rebase or merge `master` before merging if the branch is stale.
- Do not commit local runtime artifacts such as `.venv/`, logs, or caches.

## Local Notes

If you need a local npm proxy, configure it in your user-level npm config instead of this repository:

```bash
npm config set proxy http://127.0.0.1:10809/
npm config set https-proxy http://127.0.0.1:10809/
```
