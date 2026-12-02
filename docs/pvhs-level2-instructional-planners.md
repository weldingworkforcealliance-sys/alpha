# PVHS Level 2 A instructional planners

| Courses | Instructional days each | First day | Last day |
|---|---:|---|---|
| WLD 214 / 215 | 54 | December 7, 2026 | March 4, 2027 |
| WLD 220 / 250 | 55 | March 5, 2027 | June 7, 2027 |

The owner explicitly chose 54 days for 214/215 after the February 16 PVHS closure was identified. Stable section codes retain their legacy `-55` suffix; displayed counts and planner sequences use 54. The four guides contain 218 lessons, 17 exact syllabus outcomes, and 1,090 timed segments. Theory/preparation blocks are 60 minutes; paired lab blocks are 120 minutes.

## Content and provenance

The four source JSON files preserve extracted text and SHA-256 hashes of the owner-supplied DOCX syllabi. WLD 214 replaces the initially supplied WLD 210 file. No WLD 210 content is imported. Daily sequences and the formative 0–4 classroom rubric are authored teaching aids, not verbatim syllabus day plans. Syllabus grading factors are recorded in guide notes; existing gradebooks and actual marks are not changed.

Each lesson includes objectives, preparation, safety, demonstration, guided and independent practice, evidence, assessment, remediation, records, and outcome mappings. Actual WPS/SOP documents determine settings and acceptance requirements. The source calls the paired pipe course PIPE-101 in places; the owner's selected LTG course code is WLD 214. The source text is preserved without silently rewriting those references.

Curriculum authority records describe the owner's authorization to use the supplied Genco syllabi in LTG. Their approved/locked database state does not represent college committee or AWS approval. No credentials or student performance are inferred.

## Calendar assumptions

Official sources verified December 2, 2026:

- [PVHS 2026–27 calendar](https://4.files.edl.io/9909/06/01/26/131035-94ed2636-8666-4370-b60f-18d31cc6ed54.pdf).
- [PCCC 2026–27 catalog calendar](https://www.course-catalog.com/pccc/C/2026-2027/content/academic-calendar-2026-2027/48).

Monday–Friday meetings exclude the union of applicable closures. For 214/215: December 24–January 1, January 18, and February 15–16. For 220/250: March 9, March 22–April 2, and May 31. Early dismissals count as instructional dates; instructors must verify actual off-site availability and adjust delivery on those days. PCCC's regular-term end is not treated as a campus closure. Future emergency closures require recalculation.

## Scope and validation

Resolve school and cohort IDs independently: production `qsmvgyyaemjmklceyikr` / Passaic County Community College; staging `ezlvivmeneefiiwqwgqd` / LTG Welding Demonstration School. Only the four exact PVHS A sections receive planner rows. Existing B/C, night courses, 205/210 and 114/115 planner identities and guide links are preserved.

Sections remain planned, with day-one progress records that do not claim instruction started. No attendance, grades, instructor assignments, roster, or reporting activation is added. The guides are active reusable content attached to those planned sections.

The atomic migration refuses conflicting dates/counts, existing unrelated target content, and closed-date conflicts. Replays validate existing content and do not replace IDs or update timestamps. Staging apply twice and full-table fingerprints confirmed idempotency. Negative tests rejected a count of 53 and an added March 8 closure, rolling back fixtures. Non-target hashes remained identical. Production constraint validation ran inside a rolled-back transaction because staging does not contain production's compliance view; no staging schema was silently changed.

Reproduce content and checks:

Repository validation passed: 272 tests across 52 files, TypeScript checking, ESLint, migration filename checks, and the dedicated 218-lesson calendar/outcome/timeline check. Six initial text-fixture failures were caused by Windows CRLF checkout conversion; normalization to the repository's LF content resolved them without tracked changes to existing files.

```text
node scripts/build-pvhs-level2-guides.mjs
node scripts/prepare-pvhs-level2-payload.mjs
node scripts/build-pvhs-level2-migration.mjs
node scripts/check-pvhs-level2-guides.mjs
node scripts/check-migration-filenames.mjs
```

Deploy only the named migration through Supabase; do not bulk push historical migrations. A frontend deployment is unnecessary for this data-only change. On migration failure the transaction rolls back. Any post-publication reversal must first verify no delivery/attendance/grades reference the new rows, remove only this version's content and target progress rows, and restore target count/name/February 16 exception from the saved baseline; never restore whole tables.
