# PCCC Day Level 2 college-session planners

| Courses | Session dates | Instructional meetings | Days each | Daily time |
|---|---|---|---:|---|
| WLD 214 / 215 | Fall 6B: Nov 9–Dec 19, 2026 | Nov 9–Dec 17 | 22 | 214: 11:30–12:30; 215: 12:30–16:30 |
| WLD 220 / 250 | Spring 6A: Feb 3–Mar 19, 2027 | Feb 3–Mar 18 | 26 | 220: 11:30–12:30; 250: 12:30–16:30 |

## Calendar decision

Verified December 2, 2026:

- [PCCC Registrar's detailed dates](https://pccc.edu/registration/key-dates/) explicitly gives Spring 6A February 3–March 19, with the first day February 3.
- [Registration session table](https://pccc.edu/register/) independently agrees on Spring 6A and gives Fall 6B November 9–December 19.
- [Registration office page](https://pccc.edu/registration/) also gives February 3.
- [Electronic catalog calendar](https://www.course-catalog.com/pccc/C/2026-2027/content/academic-calendar-2026-2027/48) conflicts, listing February 19 for Spring 6A. This implementation uses the matching Registrar session-specific dates. The earlier chat's February 19 date was based on that conflicting catalog entry.

Meetings are Monday–Thursday, matching the existing PCCC Day Level 2 calendar. Thanksgiving recess November 25–29 removes Wednesday/Thursday November 25–26. No other published college no-class day falls inside these session meetings. February 15/16 and March 9 are not removed as PVHS closures: this is a college cohort. Spring break March 22–26 falls after Spring 6A. No Friday or weekend sessions are invented. Official session endpoints remain on sections/calendars; actual last teaching dates are Thursday December 17 and Thursday March 18.

The Registrar exam window is March 10–16. The planners introduce final preparation/evidence review during that window and the culminating practical on March 16, followed by documentation, correction and closeout through March 18. Institutional exam arrangements still govern actual delivery.

## Curriculum adaptation

The same four Genco syllabi and protected outcome/authority records are reused from the deployed PVHS guides. All 218 original source lesson topics are mapped exactly once into 96 college meetings; module boundaries and prerequisite order are retained. There are 480 timed segments totaling 60 minutes per 214/220 day and 240 minutes per 215/250 day.

This is a condensed teaching plan, not an assertion that contact hours match PVHS. Shared demonstrations and reduced repetitions fit the college blocks. Safety gates, assessment evidence and competency standards remain; unfinished competence is pending. The existing syllabus grading factors are retained in guide notes without changing gradebooks or marks.

Four readable planners and the full date/source mapping are in curriculum/pccc-level2-20261202. Regenerate with:

    node scripts/build-pvhs-level2-guides.mjs
    node scripts/build-pccc-level2-guides.mjs
    node scripts/check-migration-filenames.mjs

## Scope and deployment

Only new sections PCCC-DAY-L2-WLD214/215/220/250-2627, their two blocks, calendars, progress rows and new versioned guides are inserted. Existing courses, PVHS guides, night courses, 205/210 history, attendance, gradebooks and instructor assignments are unchanged. No rosters or report delivery are activated. New sections are planned; day-one progress has no started timestamp, actual attendance or completion.

Production's existing WLD205 schedule ends November 12, overlapping the first four Fall 6B meetings. That existing schedule/history is preserved. This is a known delivery coordination issue, not evidence that either course was actually taught on those dates.

The migration resolves school/course/cohort IDs independently in staging and production, refuses conflicting existing targets/calendars, and validates existing content on replay. Staging's compliance view differs from production; explicit timing/outcome checks run in the migration and production deferred constraints are tested in a rollback-only transaction. Apply only this migration rather than pushing unrelated historical migrations.

Staging apply-twice fingerprints were identical. A fabricated closure was rejected with all test changes rolled back. Hashes of existing sections, calendars, guides, segments, outcomes, curriculum, instructor assignments, attendance pairs and gradebooks remained unchanged. Post-deployment verification checks production timing/curriculum compliance and the same preservation hashes.

Rollback: a failed migration is atomic. After publication, first check for teaching records referencing these rows. Remove only this version's new records in foreign-key order if safe; never restore or delete shared syllabus authority or existing PVHS content.
