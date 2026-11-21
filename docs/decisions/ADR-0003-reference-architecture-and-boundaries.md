# ADR-0003 — Reference architecture and dependency boundaries

**Status:** accepted
**Date:** 2026-11-20

## Context

The blueprint defines a master coordinator, real delegated specialists, durable artifacts and replaceable capability providers. Without an implementation-level boundary, executor, storage, provider and policy code could become coupled and make testing or portability impossible.

## Decision

The release-1 Harness is a local-first TypeScript/Node.js command-line application with a deterministic core and ports/adapters architecture.

- `domain` is pure and dependency-free.
- `application` coordinates use cases through ports.
- `adapters` implement external effects and cannot decide product authority.
- `composition` is the only layer that wires concrete adapters and reads host-local configuration.
- Canonical state is filesystem/repository-backed artifacts; process-local sessions, caches and credentials are non-canonical.
- The selected executor remains an external adapter responsible for real specialist delegation.
- OmniRoute is a separate loopback gateway process; it is required for initial model calls but is unconfigured until later installation and smoke evidence.

## Consequences

The implementation can use in-memory/fake ports for deterministic tests, while a missing provider reports a structured unavailable state. No component may directly import a concrete provider or executor SDK from the domain/application layers. Introducing a database, daemon, direct model provider or non-loopback model gateway requires a new architecture decision.

## Evidence

- `docs/architecture/reference-architecture.md`
- `docs/decisions/ADR-0001-release-1-executor-scope.md`
- `docs/decisions/ADR-0002-provider-and-data-policy.md`
