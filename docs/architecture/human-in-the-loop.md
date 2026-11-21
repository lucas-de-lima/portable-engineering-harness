# Human review and escalation

H3-08 groups related questions in one review record while preserving each
question's action, context references, evidence, deadline, and status. Eligible
decision-makers are derived from the H1-05 authority policy; callers cannot
assign or widen them.

The local adapter loads `schemas/v1/authority-policy.json` and verifies its
release-1 SHA-256 pin before creating or reading a request. Approval,
rejection, and requests for information require an eligible actor. Actions
whose policy has no allowed actors, including `deploy_production`, are denied
before a request can be created. Policy-required evidence is mandatory and
its content hash and project-root location are checked at persistence and
recovery.

Escalation is an explicit append-only transition with a reason, evidence, and a
target already authorized for that action. A response deadline does not cause
an automatic decision. After the deadline, an explicit timeout transition
marks the question `timed_out`; that state cannot produce an authorization.
Silence, ambiguity, missing evidence, and timeout are never approval.

Review records use operation IDs for idempotent transitions, a revisioned
append-only history, and a content hash for state integrity. The adapter rejects
history regression, changed evidence, policy drift, and evidence paths that
resolve outside the project root. `getHumanReviewAuthorization` returns a
verified decision record only; it does not invoke an effectful adapter or
deploy anything.

No notification channel or live human-response integration is configured.
Requests and decisions are local canonical artifacts until an authorized
human response is explicitly recorded.

The local API validates the declared actor ID against policy but does not
authenticate a real person's identity. A trusted host identity attestation
must be bound to the decision API before this flow is used for real approvals;
no such identity or notification adapter is currently configured.
