# H6-H7 Security and Portability

## H6

H6 declares capability profiles for executors and models. Parallel writers require
isolated, non-overlapping paths. Repository, skill, web, MCP and agent content is
untrusted and cannot change authority or permission hierarchy.

Secrets remain outside canonical artifacts and local text is redacted. Network,
dependency and license actions fail closed when provenance or pins are absent.
Provider install/uninstall is preview-only and requires preservation, backup and
diff evidence. Schema/upstream upgrade requires backup and rollback. Canonical
retention remains versioned in the repository; benchmarks remain separate from
redistributable software.

## H7

Native Windows is the only observed primary platform. Linux and WSL2 remain
unsupported pending probes. WSL2 caches, indexes and daemons must stay separate
until evidence proves safe sharing.

H7 synthetic fixtures cover clean/customized installation, N-1 migration,
graph ground truth/freshness, interruption recovery and fixture-only cost,
latency and reliability baselines. These fixtures do not claim live platform or
provider support.
