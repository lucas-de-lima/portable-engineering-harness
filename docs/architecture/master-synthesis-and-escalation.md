# Master synthesis and escalation

The Master consumes terminal specialist reports as coordination inputs. Its
output preserves the source role, terminal status, and evidence references;
the Master emits no specialist conclusion and its `authorityDecisions` list is
always empty.

Escalations are routed deterministically: development technical conflicts go
to engineering, engineering conflicts go to architecture, architecture
conflicts go to Lucas, and scope ambiguity goes to backlog. An action named in
the authority policy routes only to actors authorized by that policy. In
particular, architecture approval and reopening route to Lucas; production has
no eligible route.

`assertMasterMayPerform` makes the restriction executable before an adapter is
called. It rejects any action that the policy does not explicitly allow for the
Master. H3 will persist these synthesis results and escalation records as
append-only run events.
