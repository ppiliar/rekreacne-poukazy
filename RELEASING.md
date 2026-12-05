# Releasing

## GitHub Actions (1-click)

Run **Actions → Release Windows Installer & Portable → Run workflow** on `main` (`patch` / `minor` / `major`, exact `X.Y.Z`, or `none` for a dry-run build). It commits, tags, and publishes the GitHub Release directly only after lint, typecheck, frontend tests, Rust tests, clippy, and both NSIS + portable builds pass.

## Local CLI

```powershell
npm version patch   # or: minor, major, 1.1.0
git push origin main --follow-tags
```

`npm version` updates `package.json`, runs [scripts/sync-version.mjs](scripts/sync-version.mjs) (`src-tauri/tauri.conf.json`, `Cargo.toml`, `Cargo.lock`), commits, and creates the `v*` tag.

> GitHub's `--generate-notes` only lists merged PRs — edit the release page on GitHub if commits went straight to `main`.
