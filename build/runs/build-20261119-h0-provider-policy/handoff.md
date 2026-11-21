# Handoff — build-20261119-h0-provider-policy

Lucas accepted the initial model-routing and data policy on 2026-11-20. All Harness model calls go through a local OmniRoute gateway; a direct provider adapter is not part of the initial release path. The gateway's upstream model route remains an explicit local allowlist, not a committed credential or implicit choice.

The Harness may use synthetic, public, internal and confidential project material when necessary, but the context assembler must send the minimum necessary, with explicit scope and budget. Secrets, credentials, authentication material and regulated data are prohibited by default. A route may receive a data class only if its local upstream provider/model record explicitly permits it. Fallback fails closed unless an eligible allowlisted route is explicitly selected.

No credential, endpoint, model, or gateway is configured yet. The safe interim behavior is no model-provider call and an explicit `unconfigured` provider status. Next, install/configure pinned OmniRoute locally on loopback, use a secret-backed upstream route, and perform one minimal synthetic/public smoke call. Record the exact upstream provider/model, gateway version, usage/cost fields and retention limitation without recording its secret.
