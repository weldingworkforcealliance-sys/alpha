# PCCC Day WLD 205 end-date correction

Owner instruction: end WLD205 on November 2, 2026, matching WLD210, while preserving lessons and attendance history.

Only PCCC-DAY-L2-WLD205-2627 changes:

- Section and section calendar end November 2, 2026; start remains September 22.
- Planned instructional meeting count becomes 23.
- Days 1–23 retain their original dates and all other fields.
- Supplemental lesson rows 24–30 retain IDs, numbering, titles, guide links, status and content; only scheduled_date becomes NULL.
- Every attendance session/record, actual delivery date, delivery archive and progress field is preserved. No completion, cancellation or replacement attendance is fabricated.

Original supplemental schedule, retained here for audit/reversal:

| Lesson | Former scheduled date |
|---|---|
| 24 | 2026-11-03 |
| 25 | 2026-11-04 |
| 26 | 2026-11-05 |
| 27 | 2026-11-09 |
| 28 | 2026-11-10 |
| 29 | 2026-11-11 |
| 30 | 2026-11-12 |

Production has finalized attendance on November 9–12 and a completed actual lesson delivery on November 11. These remain historical facts even though the corrected planned course boundary is November 2. Current progress remains day 30; it is not rewound or marked complete. All 30 lessons remain available, including the seven undated supplements.

This correction supersedes the WLD205 overlap note in the PCCC college-session planner documentation. WLD214/215 still begin November 9. WLD210 and all other sections remain unchanged.

## Validation and deployment

Atomic migration resolves the exact section in production and the primary staging school, permits only the known old/new dates and counts, checks all 30 lesson identities, and refuses unexpected supplemental titles/dates or calendar changes. It fingerprints protected history/content tables inside the transaction and compares every non-date planner field and non-target section/calendar before committing.

Staging apply-twice/rollback dry run, committed apply, identical replay fingerprints, and negative unexpected-date test passed. Production deferred constraints passed in a rollback-only dry run. External fingerprints confirm unchanged attendance, delivery, guide content and progress. Migration filename and whitespace checks passed. No application code/schema/auth changes or frontend deployment are required.

Production originally had November 12/30 days; staging had a mixed state of section end November 2, calendar end November 12 and 30 days. The migration normalizes both without changing history. Apply only this migration, not unrelated historical migrations.

Rollback, if needed after checking later changes: restore the affected section/calendar end dates and prior count for that environment, and restore the seven dates above by exact section code/day number. Do not change actual history, guide content or progress.
