# Blueprint Reading — Spring 2027 LTG preparation

This release prepares fourteen content modules across thirteen instructional blocks and a final assessment in course Week 14. The term is January 27–May 11, 2027; recess is March 22–28 and finals are May 5–11. Official course code, section, meeting days/times, and institutional contact-minute rules remain unconfirmed. The provisional allocation is thirteen 195-minute blocks plus a proposed 120-minute final; it is not a registered timetable.

## Native course delivery

- Fourteen student lesson units, supplemental math practice, and a lesson index.
- Twenty-three native formative sets with 344 automatically scored questions. Thirty-two written formative prompts remain instructor-reviewed lesson activities.
- Nine manually marked instruments: Exam 1, Exam 2, midterm, Projects 1–3, Labs 1–2, and final. The first eight each carry 10%; the final carries 20%. Every instrument is out of 100 points. Project 1 preserves its original six rubric groups.
- One draft guide with fourteen logical blocks, 34 continuous segments, 76 resources, five course outcomes, and 53 outcome links. Lab 2 occurs in Week 12; Project 2 in Week 9; Project 3 in Week 13.

## Student and instructor workflows

Practice uses the existing `/join/[code]` entry with a scoped version-2 saved-attempt runtime. Numeric formats and calibrated measurement evidence are checked on the server. Other classroom activities continue through their existing implementation. The generic submission endpoint rejects TECH105 practice so it cannot bypass the saved-attempt rules.

Graded work uses `/tech105/join` and `/tech105/join/[code]`. Students enter the instructor's code and their exact roster ID. Attempts use hashed random tokens, serialized saves, conflict detection, and idempotent submissions. Response copies contain typed answers and references; they do not embed drawing files or paper annotations. Equivalent typed feature tables are supported by the source instruments.

Instructors use `/classroom/tech105?section=<section UUID>`, optionally with `assessment=<instrument ID>`. The server verifies school membership and native gradebook access. Only active roster identities may start graded work. Pending submissions create no zero grade. Instructors save question scores and feedback, then explicitly release a complete score into the native gradebook. Corrections require a reason and an expected native revision. Student receipts show only released scores and feedback, including explicit zeros. Receipt recovery remains available after an assignment closes, subject to active-school access.

The course progress view leaves the overall grade pending until all nine assessments have scores. It does not finalize institutional grades. Practice has no course-grade weight.

## Content isolation

This is a public repository. Graded prompts, private answer guidance, 506 rubric criteria, import payloads, historical source documents, and student responses are not committed here. Student lesson resources and 33 graded drawing SVGs are allowlisted. The private imports live in the project deliverables directory outside the Git worktree. The schema migrations seed no real assessment questions or keys.

The staging imports use new immutable practice slugs and reject repeat imports rather than replacing older questions or submissions. Instructor keys live in an unexposed private schema with no direct browser table grants. Public RPCs return a deliberately limited student payload.

## Staging status and release order

The isolated Gltg staging database is accessible. The practice and manual grading migrations, 23 inactive practice sets, nine inactive graded instruments, nine weighted gradebook items, and draft guide have been installed there. The working course and synthetic rehearsal sections remain inactive. Official section IDs and meeting times are not inferred from the synthetic setup. Production has not been modified.

Local PostgreSQL and component tests cover recovery, conflicts, explicit zero versus pending work, score withholding, roster isolation, private payload access, manual marking, and native grade corrections. Hosted rehearsals use a synthetic learner and rollback transactions; they do not leave course grades or active assessment sessions.

Before student release, deploy the reviewed frontend, confirm official academic bindings and contact-minute requirements, map logical blocks to actual class meetings, complete institutional review, and activate the approved course resources. Keep the administration packet separate and unchanged. If rollout is paused, close new sessions and retain drafts, submissions, and grade revisions; never remove academic history to undo a deployment.
