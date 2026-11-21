# Installation reconciliation

H3-09 reconciles the requested installation toggle with the managed-target manifest, installation record, referenced artifacts, workspace resolver, Git-root evidence, and timestamps. The application layer is pure; the local adapter hashes and reads only explicitly named project-relative files. Project manifests may be JSON or the existing top-level scalar YAML subset; duplicate YAML keys are rejected.

Each decision is stored as an immutable record under `build/runs/<run-id>/installation-reconciliations/`. Its ID is derived from the run and request IDs, while its state hash covers the full record. A matching `installation.reconciled` event is appended to the run event log. Repeating the same request and evidence returns the existing record without adding another event; reusing a request ID with changed inputs is rejected, so a new observation requires a new request ID. Reads verify record integrity and re-check every referenced file's hash and modification time.

The policy fails closed:

- A disabled toggle with no installation evidence reports `not_installed`; it does not uninstall.
- An enabled toggle without a prior installation and without consent evidence requests consent.
- Consent evidence may report `installation_required`, but that disposition is not an installation authorization token.
- An existing installation is accepted only when the manifest, completed record, source revision, artifact references, and ordered timestamps agree.
- Toggle conflicts, missing or inconsistent evidence, future timestamps, or an unverified Git root require input and never trigger repair.
- Paths must be relative to the project root. Evidence symlinks resolving outside the root, non-files, and changed evidence are rejected.

This adapter does not invoke an installer, modify a managed target, authenticate a person, or contact an external service. `gitRootVerified`, `sourceRevision`, and operator-consent evidence are supplied by the AI-first workflow; they are recorded as inputs, not independently authenticated claims. Real installation still requires an authorized host workflow that verifies the repository identity and obtains trusted operator attestation before performing bounded writes.
