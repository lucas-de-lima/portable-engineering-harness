# ADR-0002 — Initial model provider and data policy

**Status:** accepted
**Date:** 2026-11-20

## Why this is a decision

The executor capability probe establishes specialist delegation in Codex Desktop. It does not authorize transmission of repository data, provide credentials, or prove a model gateway. Selecting the routing and data policy changes data exposure, cost, operational ownership, and the later provider adapter contract.

## Facts established

- No model-provider credential, endpoint, model identifier, or gateway is configured in this repository.
- Codex Desktop is the selected executor adapter; its host model path is not automatically a direct provider integration for the Harness.
- Canonical artifacts and local logs exclude secrets by policy.

## Decision

All Harness `model.complete` calls use an OmniRoute gateway. A direct provider adapter is deliberately out of scope for the initial release path. OmniRoute must be local/self-hosted and bind only to loopback until a separate deployment decision authorizes another topology.

The gateway is not a data-policy bypass: every upstream provider and model selected by the gateway remains subject to this policy. The committed policy names capability profiles only; the local, non-committed gateway configuration maps each profile to an exact upstream provider/model from an explicit allowlist. No model identifier, credential, endpoint, or upstream provider is inferred from Codex Desktop or committed to this repository.

The Harness may use `synthetic`, `public`, `internal`, and `confidential` project material when it is necessary for the task and selected deliberately by the context assembler. It must minimize the transmitted context (retrieval, scope, token/cost budget, deduplication and summaries/references where sufficient), rather than send a repository or conversation wholesale. Secrets, credentials, authentication material and regulated data remain prohibited by default; regulated data needs a separate project/profile authorization.

Automatic fallback is disabled. A route change, including an OmniRoute automatic selection, is valid only when the exact candidate upstream provider/model is on the local allowlist and its approved data classes include the current request classification. Otherwise the call fails explicitly without sending the context.

## Safe interim policy

Until OmniRoute is installed, configured with a local secret, and smoke-tested, the Harness makes no model-provider calls. It may execute through the already-probed Codex executor, while model-provider-dependent capabilities report `unconfigured`.

## Recommended initial baseline

Use an explicit local route for the first smoke test with synthetic/public material only. It establishes gateway operation, not authorization to transmit real project data. Before a profile may receive `internal` or `confidential` material, record its exact upstream provider/model, processing/retention terms and allowed data classes in the local gateway configuration; do not rely on generic gateway claims.

## Required record when accepted

```yaml
gateway_id: omniroute
transport: local-loopback-gateway
model_policy: local-profile-to-explicit-upstream-provider-model-allowlist
credential_source: local-secret-reference-only
allowed_data_classes: [synthetic, public, internal, confidential]
prohibited_data_classes: [secrets, credentials, authentication_material, regulated]
context_rule: minimum-necessary-with-budget-and-provenance
upstream_route_change: allowed-only-within-matching-allowlist-and-data-class
fallback: fail-closed-unless-an-eligible-allowlisted-route-is-explicitly-selected
retention_and_processing: per-upstream-route-recorded-locally-before-use
```
