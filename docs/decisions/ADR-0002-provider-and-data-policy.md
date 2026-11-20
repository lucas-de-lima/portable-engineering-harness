# ADR-0002 — Initial model provider and data policy

**Status:** proposed — requires Lucas decision
**Date:** 2026-11-19

## Why this is a decision

The executor capability probe establishes specialist delegation in Codex Desktop. It does not select a direct model provider, authorize transmission of repository data, provide credentials, or prove a gateway. Selecting one of those changes data exposure, cost, operational ownership, and the later provider adapter contract.

## Facts established

- No model-provider credential, endpoint, model identifier, or gateway is configured in this repository.
- Codex Desktop is the selected executor adapter; its host model path is not automatically a direct provider integration for the Harness.
- OmniRoute is optional by product decision and cannot be a core dependency.
- Canonical artifacts and local logs exclude secrets by policy.

## Decision required

Select the first direct provider and the most permissive repository-data classification it may receive. The selection must state the model or model-selection policy, where data is processed/retained, credential source, allowed data classes, and fallback rule.

## Safe interim policy

Until this ADR is accepted, the Harness makes no direct model-provider calls. It may execute through the already-probed Codex executor, while all provider-dependent capabilities report `unconfigured`.

## Recommended initial baseline

Use one direct provider only, configure it through local environment/secret storage, and allow only synthetic or intentionally public data during the first integration smoke test. Do not introduce an automatic cross-provider fallback. Expand to internal or confidential repositories only after Lucas explicitly accepts the provider's data handling and retention terms.

## Required record when accepted

```yaml
provider_id: to_be_selected
model_policy: exact-model-or-approved-selector
transport: direct-api-or-approved-local-runtime
credential_source: local-secret-reference-only
allowed_data_classes: [synthetic, public]
prohibited_data_classes: [confidential, regulated, secrets]
retention_and_processing: to_be_confirmed
fallback: disabled-until-explicitly-approved
```
