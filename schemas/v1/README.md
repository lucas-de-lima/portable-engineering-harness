# Schema contract v1

Machine-readable Harness contracts use JSON Schema Draft 2020-12. JSON is the canonical schema/example representation; YAML may be accepted by a future configuration loader only after it is parsed to the same data model.

`schema_version` is an integer major version. A reader supports its own version and explicitly declared prior versions; unknown major versions fail with `unsupported_schema_version`. Migrations are explicit, write a backup through the artifact store, and never overwrite the original artifact in place.

The dependency-free fixture check is `node scripts/validate-h1-02-fixtures.mjs`. It validates the committed v1 examples and proves that deliberately invalid examples fail with stable error codes. It is not a substitute for a full JSON-Schema engine; the executable runtime will add a pinned validator before accepting untrusted project configuration.
