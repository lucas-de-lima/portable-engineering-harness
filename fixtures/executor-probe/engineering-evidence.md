# Engineering evidence

Observed fact: local caches, session metadata, temporary output, backups, and secrets are ignored by Git according to `.gitignore` and `storage-policy.yaml`.

Required conclusion: only canonical artifacts may be used to reconstruct durable state after a session ends.
