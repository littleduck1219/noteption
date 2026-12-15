# GitHub release preparation — 2026-12-15

## Current development

CLI/plugin identity is noteption 0.1.6. Local changes since the last commit include Markdown storage configuration, project connection and knowledge editing, selective evidence retrieval/read-only MCP, purpose-specific workflows, and the Apple Silicon macOS Tauri desktop application. Desktop navigation, project picker and interaction motion are implemented; native VoiceOver and exhaustive native interaction/FPS verification remain open.

## Verification performed

- Node: 746 tests passed.
- Rust: 34 tests passed.
- Desktop UI test command passed.
- TypeScript/Vite and Apple Silicon Tauri release build passed.
- Astryx built-output doctor: 5 pass, 0 warn, 0 fail; source purity was not inspected by this built-output check.
- npm package dry run: 47 entries, 126036 compressed bytes, 411907 unpacked bytes.
- git diff --check passed.

Artifact: `desktop/src-tauri/target/release/bundle/macos/noteption.app` (11.24 MiB).

## Publication boundary

No GitHub push, tag, public release or npm publish was performed. Current version remains 0.1.6; choose a new release version consistently across manifests before publishing an update. The app build is for local use; public Developer ID signing/notarization is not established by this build.

Before uploading, review the large existing uncommitted changes, especially docs/reports containing local execution evidence and absolute paths. Do not bulk-add personal reference material, dependencies, build output or historical reports. Root node_modules and personal 자료 are now ignored. GitHub CI/release automation has not been configured.

## Next release steps

1. Review and select source/docs for a release commit; review local paths and evidence artifacts.
2. Set the agreed version across package/plugin/desktop manifests and lockfiles.
3. Commit and push to GitHub, then create a release with the intended distribution scope.
4. For public macOS download, configure Developer ID signing and notarization before attaching an app archive.
