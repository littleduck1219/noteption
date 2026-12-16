# noteption 0.1.7 Linux preview

Linux x86_64 packages are built on Ubuntu 22.04 using `.github/workflows/linux-release.yml`. The release job depends on Node tests, desktop UI checks, Rust tests, packaging and a 15-second Xvfb native-launch check. Tag pushes publish a prerelease only after these gates succeed. Linux arm64 source builds are allowed but not runtime-verified. Windows and Intel Mac remain outside this release.

macOS retains native overlay configuration in `tauri.macos.conf.json`. Linux uses native decorations, standard XDG Obsidian configuration and the normal guarded window-close path; the macOS application-menu assumption is compiled only on macOS.

No signing or notarization claim is made. CI launch under Xvfb is not full interactive desktop verification. Downloaded artifacts include SHA256SUMS. The release does not migrate vault data or machine-local project paths.

Earlier Linux CI runs exposed legacy files in the publication snapshot and tests sensitive to temporary-path length and timestamp granularity. The obsolete test was removed from that snapshot, budget-boundary fixtures now use a controlled canonical path length, and directory-mutation tests explicitly advance the timestamp. Production byte caps and path guards were not relaxed.
