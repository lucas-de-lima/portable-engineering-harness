# Handoff - H6/H7

Status: completed with synthetic evidence.

H6 declares capability profiles, non-overlapping writer scopes, untrusted-input
handling, secret redaction, dependency/network trust, provider change previews,
schema upgrade rollback, retention and release inventory.

H7 declares native Windows, Linux and WSL2 profiles. Native Windows retains
observed-with-gaps support; Linux and WSL2 remain unsupported pending live
probes. WSL2 caches/indexes/daemons stay separate.

Synthetic fixtures validate clean/customized install preservation, N-1 schema
upgrade, graph precision/recall and freshness, interruption recovery and
fixture-only performance baselines. No live installation or external provider
call was performed.

Next ready item: H8-01.
