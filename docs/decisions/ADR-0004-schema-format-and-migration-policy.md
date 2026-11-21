# ADR-0004 — Schema format and migration policy

**Status:** accepted
**Date:** 2026-11-20

## Decision

Version 1 uses JSON Schema Draft 2020-12 as the canonical machine-readable contract format. JSON examples and schema files are committed under `schemas/v1/`. Human-authored YAML may be supported later only by parsing it to the exact same data model before validation.

`schema_version` is a major integer. An unknown version fails explicitly; readers support only their own major plus explicitly declared compatibility. Migrations are versioned transforms, create a local backup through the artifact store, emit a migration report, and preserve the original artifact on failure.

The initial dependency-free fixture validator verifies contract invariants and error codes without adding a package. Before untrusted runtime configuration is accepted, the executable scaffold must add a pinned full JSON-Schema validator and run the same fixtures through it.

## Scope

This decision defines workspace, source build-state, managed-target project-manifest and installation-record contracts. Agent, pipeline, run, event, evidence and provider contracts are H1-03 work.
