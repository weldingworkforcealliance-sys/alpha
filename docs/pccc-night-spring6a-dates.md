# PCCC Night WLD120/150 Spring 6A date alignment

Both sections now use February 3–March 19, 2027, matching the PCCC Day Spring 6A session. Source: [Registrar key dates](https://pccc.edu/registration/key-dates/), verified December 2, 2026. The owner explicitly selected these dates. They differ from the catalog's conflicting February 19 start.

Monday–Thursday yields 26 available meeting dates. No published college closure falls inside this span; spring recess starts March 22. PVHS-only closures are not applied.

The existing 24 core lesson rows per course retain every ID, day number, title, guide link and status. They are scheduled sequentially on the first 24 eligible dates, February 3–March 16. March 17–18 are marked as teaching-day special schedules for review/practice/makeup using existing lessons. No duplicate guide content or extra lesson rows are created. The section's planned_instructional_days remains 24, representing the retained core lesson sequence; the calendar has 26 meeting opportunities. Session end March 19 is Friday, not an invented class meeting.

Existing night times remain WLD120 17:00–18:00 and WLD150 18:00–21:45. All attendance, actual delivery, progress, grades, source guides and other sections remain unchanged. The target courses had no recorded attendance or delivery when inspected.

## Validation

Atomic migration validates the original/new dates, Monday–Thursday calendar, lesson numbering, guide links, lack of conflicting closures and lack of target delivery before rescheduling. Protected content/history hashes and all non-date planner/section/calendar fields are compared inside the transaction. Existing calendar exceptions cannot be overwritten.

Staging contains only five preview lessons per target section, unlike production's complete 24. The migration explicitly permits that known staging fixture only for the primary demonstration school; it requires all 24 in production. Staging apply twice and replay fingerprints passed; an injected closure correctly rolled back. A rollback-only production run exercised all 48 lessons and deferred constraints successfully. Migration filename and whitespace checks passed. This is a data-only correction, with no application code or schema changes.

## Deployment and rollback

Apply only this migration. Restore old section/calendar bounds February 8–March 20 and the 24 sequential Monday–Thursday lesson dates February 8–March 18 only if a reversal is needed and no later delivery has occurred. Remove only the four newly added March 17/18 review exceptions. Never alter historical attendance/delivery or guide content.
