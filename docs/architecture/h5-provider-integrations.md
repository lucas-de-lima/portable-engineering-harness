# H5 Provider and Integration Contracts

H5 uses an opt-in provider manifest. External providers are not represented as
functional until their source, pin, license, platform support and live smoke
evidence have been checked.

## Provider states

- `smoke_verified`: observed live round trip and recorded evidence.
- `contract_only`: adapter contract exists, but no live provider call has been verified.
- `unconfigured`, `optional-unconfigured`, `not_configured`: no provider call is allowed.
- `unavailable`, `denied`, and `stale`: honest capability-matrix outcomes, never fabricated success.

## Initial providers

CodeGraph and Graphify use separate query intent and require source verification
of overlap. ai-memory is external and optional; canonical handoffs remain in the
repository. ECC and Matt Pocock are skill sources, but collections are not
cloned automatically.

Anthropic publications require lawful storage, citations and freshness metadata.
Spec Kit concepts map to existing Harness artifacts without duplicating status
or authority. Harness2 is an isolated evaluation proposal only, with licensed
benchmarks and no runtime product dependency.

OpenTelemetry defines the local trace contract. Phoenix is optional and the
local exporter remains functional without it. OmniRoute is mandatory for model
calls but unconfigured until loopback endpoint, exact route allowlist and
credentials are supplied locally.

The federated context assembler deduplicates references, separates facts and
inferences, applies a token budget, and never grants provider access implicitly.
