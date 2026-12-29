# sf-agentic-tools v0.3.1

Pinned release from the sf-agentic-tools project, tag v0.3.1, source commit
b10ab199bce73a5cc6a357faa267abac5080862a. The archive, catalog and release manifest
retain their release hashes. SHA256SUMS uses the local catalog filename.

To upgrade, replace the archive, manifest, catalog, notice/license and checksums,
update the dependency and adapter version, regenerate the lockfile, and run the
policy, real-runtime and built-Electron tests. Review new action effect flags and
filesystem inputs before exposing them.

The build bundles the SDK separately so import.meta.url resources remain beside
it, relocates dependency resource directories, and copies non-code resources.
Salesforce Core's public memory-logger mode replaces its relative Pino worker
transport within this isolated bundle; its error buffer is capped at 64 entries.
The computed Agent Script SDK import is made literal so the dependency is included.
This avoids changing the host environment or shipping a node_modules tree.
Code Mode runs in its own bundled ESM worker. The worker loads the version-pinned
QuickJS WebAssembly binary beside it. A runtime smoke test exercises both files
outside the checkout. Bundled dependency licenses, including the worker and
QuickJS, are collected in THIRD_PARTY_NOTICES.md.

## Ongoing verification

The Plugin checks workflow runs on pull requests, main pushes, manual dispatch
and every Monday at 01:17 UTC. It performs a clean install, verifies the SDK
pin and checksums, runs the full offline suite and checks the packaged plugin.
The separate built Electron suite exercises agent discovery, approval boundaries
and evidence retrieval on relevant pull requests.

The 100 requests in `src/fixtures/code-search-100.json` were frozen before
scoring SDK 0.3.0. The expected method ranked first 54 times and appeared in the
first five 75 times. Seven searches returned no matches. Two read requests
ranked an unintended effectful method first. These are regression thresholds.
Use fresh requests to measure generalization. Always review the suggested method
and permissions. Search results never grant access.
