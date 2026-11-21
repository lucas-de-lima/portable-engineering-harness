# Role capability visibility

The capability matrix records a separate tool/provider observation for every
registered role, including the Master. It is intentionally not an inheritance
mechanism: if an executor host did not explicitly expose a capability to a
role, the matrix reports `unavailable` rather than copying it from another
agent or from the role registry.

Each matrix cell uses exactly one state: `available`, `unavailable`, `denied`,
`stale`, or `unverified`, with evidence and limitations. `available` is the
only state that permits use. A provider being configured in a file is not
evidence of availability; the host/provider adapter must report it for the
specific role.

The current Codex Desktop/native-Windows adapter has no attached host inventory
bridge. Its release-1 matrix is therefore a truthful all-`unavailable`
baseline, not a claim that tools are inherited by delegated specialists. H5
will add provider-specific smoke evidence to this same matrix.
