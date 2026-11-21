# ADR-0005 — Execution artifact contracts

**Status:** accepted
**Date:** 2026-11-20

The Harness records real delegation and recovery through typed artifacts rather than conversation memory. Version-1 execution contracts cover agent manifests, stages, pipeline definitions/instances, delegations, runs, events, handoffs, evidence and provider status.

Every delegation has an attempt number and explicit status; retry creates another delegation record rather than overwriting the first. Provider status is observed and uses `unconfigured`/`configured`/`connected`/`smoke_verified` rather than a boolean. Events require a data classification and must not contain raw secrets.

See `schemas/v1/execution-contracts.schema.json` and `docs/architecture/execution-contract-map.md`.
