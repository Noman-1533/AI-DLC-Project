---
bolt: 007-weighing-session
created: 2026-11-10T11:49:00Z
status: accepted
superseded_by:
---

# ADR-003: Copy the station recipe into the session when it starts

## Context

A session weighs the lines of one recipe, possibly over a long time: it can be quit, resumed by another operator, or resumed after a server restart (NFR-4).

The data behind each line comes from three places:
- target, tolerance, uom and lot from OrgaTEX (read through the gateway);
- container and tare from the WeighingMS container master (unit 003), which can be changed in the seed (NFR-15);
- the scale from the selection rule, which depends on a configurable threshold.

The data standard already requires a snapshot of target and tolerance on each *weighing record* at confirmation (data-stack rule 3). It does not say what the session itself relies on between confirmations.

If the session re-read everything on every request, a resumed session could find a different tare, a different scale (threshold changed) or a different line set than the one it started with. Confirmed and unconfirmed lines of one batch would then follow different rules.

## Decision

When a session is **created**, each station-recipe line is copied into `session_component`:
- seq, dyestuff code, name and uom;
- lot, container and tare;
- target and tolerance;
- the **selected scale id**.

From then on, everything that session does reads its own copy. That covers the active component, the scale, the live evaluation and, in later bolts, re-tare, confirm and the weighing-record snapshot.

A **resume** never re-reads the recipe into the session. The selection call (bolt 006) still reads OrgaTEX, to set and check the batch status.

Changes to the container master or the threshold apply to sessions **started after** the change.

## Rationale

A session must be internally consistent and reproducible after a restart; that is the point of NFR-4. One stored copy gives the later weighing records (NFR-7) and the ticket (bolt 015) a single source. It also makes the active component derivable from stored states alone, with no network call.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Re-read the recipe and container master on every request | Always the newest data | A resumed batch can change tare or scale mid-way; a resume or live poll fails whenever OrgaTEX is down; every 10 Hz poll would call OrgaTEX | Inconsistent sessions; makes the live view depend on OrgaTEX |
| Store only seq + references, cache the recipe in memory | Small tables | The cache is lost on restart, which is exactly NFR-4's case | Fails the restart requirement |
| Copy at session start (chosen) | Consistent, restart-safe, one source for records and ticket; live view needs no OrgaTEX call | A tare corrected in the seed does not reach a session already running | - |

## Consequences

### Positive

- Resume after quit or restart continues on exactly the same lines, scales and tares (NFR-4).
- The live view reads only the database and the scale - an OrgaTEX outage does not stop weighing in progress (write-back is handled separately, bolt 014).
- Weighing records in bolt 010 copy their snapshot from the session component.

### Negative

- A container-master correction during a running batch is not picked up by that batch. In the training scenario tares are fixed. A correction mid-batch would need a deliberate *later* operation (not in scope).
- Slightly more data stored per session (a handful of lines).

### Risks

- If OrgaTEX changes a recipe after the session started, the session keeps the old lines. This is acceptable because OrgaTEX recipes are read-only to WeighingMS (C-01), and a released batch's recipe is not expected to change. The session start time is recorded, so any later question can be traced.

## Related

- **Stories**: 004/001 (resume), 004/002 (scale per component), 004/003 (evaluation), later 004/006 (record snapshot)
- **Requirements**: NFR-4, NFR-7, NFR-15, D-10, C-01
- **Standards**: extends `data-stack.md` rule 3 (snapshot on record) to "snapshot on session start, then on record"
- **Previous ADRs**: ADR-002 (the session this snapshot belongs to is unique per batch)
