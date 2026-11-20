# ADR-0001 — Release 1 executor scope

**Status:** accepted for the under-construction baseline
**Date:** 2026-11-19

## Context

The Harness requires genuine specialist delegation. The only runtime evaluated in this source repository is Codex Desktop on native Windows, with a synthetic probe that observed delegation, controlled failure, interruption, and artifact-only resume.

## Decision

Release 1 begins with one reference adapter: Codex Desktop on native Windows. The adapter boundary remains explicit so other executors can be added only after their own observed capability probes. Linux and WSL2 are not supported by this increment; their lack of validation is surfaced in the support matrix, not hidden behind a portability claim.

## Consequences

- The product does not replace mandatory specialist agents with same-context personas on unsupported hosts.
- Every later executor must populate the shared capability matrix and preserve the same authority, evidence, safety, and production-boundary invariants.
- Windows support itself carries declared gaps: the host did not expose an authoritative client version or per-agent tool inventory, and the probe did not prove host-enforced filesystem isolation, nested delegation, or parallelism.
- This decision is a build baseline, not a release-readiness decision. Extending support requires evidence, not an edit to this ADR alone.
