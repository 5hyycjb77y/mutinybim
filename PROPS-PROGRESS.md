# Property tests · handoff

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0. Each entry names its parent. See git log for the SHA of the last entry.

- **Ran** · Phase 0 on d6c8f8a9. npm ci from unchanged manifests, 37 + 17 + 5 focused suites, 480 + 193 + 65 passed, 8 skipped. Baseline red list empty. CLI's existing file test incidentally opened a temporary local endpoint. No live MCP verification claimed. **Design** · Next build and challenge seven checks. Findings 0 confirmed. Needs a human · live transport, full-machine verification and any publication.

- **Ran** · Phase 1 after fb2150b. Registered 236 sendable commands. All seven Jest tests passed in 3.869 s with the transform cache, including seven injected mismatches, same-seed equality, the stale Set and shrinking controls. Initial CI exposed a generator assumption about boolean schemas, now corrected. A pilot shrink of a translated polygon could expand a single edge drastically. Survey origins are now pinned during reduction. Findings provisional pending corpus replay. **Design** · Run chunks, verify signatures and isolate small repairs. Needs a human · #963 landing history semantics.
