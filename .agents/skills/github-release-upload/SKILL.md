---
name: github-release-upload
description: >-
  Distributing desktop builds (Electron installers, portables) through GitHub
  Releases without any API key touching the agent: three zero-custom-backend
  patterns (pre-authenticated gh CLI, GitHub Actions auto token, manual web
  upload), clean distribution folder layout, checksums, and the secret-hygiene
  rules that keep tokens out of commands, logs and transcripts.
---

# GitHub Release Upload

A GitHub Release is a static file host with versioning, download counts and
permalinks — no server, no custom API, no database. The only credential story
that works is one where the **agent never sees the token**.

## The three patterns (pick by trust level)

### 1. Pre-authenticated gh CLI (recommended for local releases)

The user runs `gh auth login` **once, interactively**. The token lands in the
OS keychain, owned by gh. After that the agent only issues plain commands and
never touches a credential:

```powershell
gh auth status                          # agent: verify auth exists, prints no token
gh release create v1.7.6 --draft --title "DAEDALUS Studio 1.7.6" `
  --notes-file RELEASE-NOTES.md `
  "dist-release/1.7.6/DAEDALUS Studio Setup 1.7.6.exe" `
  "dist-release/1.7.6/DAEDALUS Studio 1.7.6.exe" `
  "dist-release/1.7.6/SHA256SUMS.txt"
gh release view v1.7.6                  # confirm assets, then publish in browser
```

Key flags: `--draft` (immutability only applies after publish — draft first,
inspect, then publish), `--generate-notes` (auto changelog from PRs),
`--notes-file`, `--verify-tag`, asset globs (`./dist-release/*`), and
`'file.zip#Label'` for display labels. `--fail-on-no-commits` avoids duplicate
releases on re-runs.

### 2. GitHub Actions (recommended for every push / tag)

The agent pushes code and a tag; the workflow does build + publish. The token
is `secrets.GITHUB_TOKEN` — injected by GitHub itself, scoped to the repo,
never user-managed, never agent-visible:

```yaml
on:
  push:
    tags: ["v*"]
permissions:
  contents: write
jobs:
  release:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci && npm run build
      - run: npx electron-builder --win nsis portable --publish always
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

electron-builder uploads the installer, portable, `.blockmap` and
`latest.yml` (auto-update metadata) in one step. Set `releaseType: draft` in
the `publish` config so a human publishes. Since v27, publishing is **never
implicit**: pass `--publish always` (or `onTag`) explicitly.

### 3. Manual web upload (zero tokens, zero tooling)

Create the release in the browser (Releases → Draft a new release), tag it,
**drag the .exe files onto the asset box**, paste the release notes, publish.
Best when CI is not set up or the machine lacks gh. The agent's job is only to
produce the clean folder below.

## Clean distribution folder (produce this regardless of pattern)

```
dist-release/<version>/
├── DAEDALUS Studio Setup <v>.exe   ← installer (NSIS)
├── DAEDALUS Studio <v>.exe         ← portable
├── ...exe.blockmap                 ← differential-update metadata
├── latest.yml                      ← electron-updater feed (if generated)
├── SHA256SUMS.txt                  ← integrity manifest
└── RELEASE-NOTES.md                ← pasted/attached to the release
```

Generate checksums before upload; users verify with
`sha256sum -c SHA256SUMS.txt` (or `Get-FileHash` on Windows):

```powershell
Get-ChildItem -File | Where-Object { $_.Extension -in '.exe','.yml' } |
  ForEach-Object { "{0}  {1}" -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash, $_.Name } |
  Set-Content SHA256SUMS.txt
```

Keep `dist-release/` out of git (it duplicates `release/` output); `.gitignore`
it and treat it as the upload staging area only.

## Secret hygiene (the whole point)

- **The agent never handles a token.** Auth is `gh auth login` (user-owned,
  keychain-stored) or `secrets.GITHUB_TOKEN` (GitHub-injected). If a workflow
  you are writing needs a token, reference the secret expression — never a
  literal.
- `gh auth status` proves auth without printing secrets. `gh release create`
  reads the keychain itself; no `GH_TOKEN=...` prefix ever appears in an agent
  command.
- A personal access token pasted into a command, script, log or transcript is
  burned: treat it as compromised and rotate.
- Draft-first is also secret hygiene: an accidental `--publish` is a release
  the world can see; a draft is recoverable.

## Before you finish

| Mistake | Fix |
| --- | --- |
| Agent asks for or echoes a token | Agent runs `gh auth status`; user owns auth |
| `GH_TOKEN=<literal>` in any command | Reference `secrets.GITHUB_TOKEN` or rely on gh keychain |
| Publishing directly (`--publish always` locally) | `--draft` first, inspect assets, publish after review |
| Uploading stale `release/` exe from an old build | Rebuild, bump version, copy into fresh `dist-release/<v>/` |
| No checksums | SHA256SUMS.txt generated from the exact uploaded files |
| Old versions accumulated in `release/` | Only upload the current version's artifacts |
| Missing `latest.yml` / `.blockmap` | Breaks electron-updater differential updates — upload if generated |
