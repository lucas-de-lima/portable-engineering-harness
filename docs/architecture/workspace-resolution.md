# Workspace and work-mode resolution

H2-03 resolves invocation identity from four explicit signals: the current
prompt, a parsed workspace manifest, Git-root verification, and the manifest's
observed timestamp. The resolver returns `resolved`, `reconcile`, or
`needs_human_input`; it never silently changes a Harness build into target work.

The local evidence adapter intentionally parses only top-level YAML identity
scalars. It is sufficient for the source manifest bootstrap and does not claim
general YAML validation. H1 schema validation remains the authority before
untrusted runtime configuration is accepted.

| Condition | Outcome |
|---|---|
| Prompt and manifest agree; Git root verifies | `resolved` |
| Manifest missing, Git root absent, or timestamp is inconsistent | `reconcile` |
| Prompt would cross Harness-source and managed-target boundaries | `needs_human_input` |

Resolution is read-only. Reconciliation or installation may create state only
after the agent obtains the permissions required by the AI-first bootstrap.
