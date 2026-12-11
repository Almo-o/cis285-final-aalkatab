# AI Log – CIS 285 Final Project
**Student:** Almoatasam A. (`aalkatab`)  
**Feature:** F1 – Close a group

## AI Tools Used

- Claude Opus 5.5 – Primary coding and development assistant.
- Claude Sonnet – Independent review assistant.

The project was organized into separate AI-assisted tasks to keep architecture analysis, feature planning, review, implementation, and testing organized.

---

## 1. Architecture Agent – Understanding the Existing Application

**Tool:** Claude Opus 5.5

**My prompt:**

> I am working on my CIS 285 final project using the Spliit application. Before making any changes, I want to understand how the existing application works.
>
> Examine the project structure and focus on the following:
> - Next.js pages and React components.
> - tRPC routers and API procedures.
> - Shared libraries and validation.
> - Prisma schema and PostgreSQL database.
>
> Create a PlantUML component diagram showing the existing architecture and how the different layers communicate.
>
> Also examine prisma/schema.prisma and create a class diagram containing all existing models, their main fields, enums, and relationships.
>
> Finally, trace how adding an expense works, starting from the React form through the API and ending at the database. Include actual file names.
>
> Do not modify the application code yet. Only analyze the existing system and create the required documentation.

**Agent output:**
- `design/final/architecture.puml`
- `design/final/data-model.puml`
- Existing architecture explanation.
- Existing data model explanation.
- Add-expense request trace.

## 2. Feature Planning Agent – Requirements and Design

**Tool:** Claude Opus 5.5

**My prompt:**

> Now that the existing architecture is understood, I want to implement F1 – Close a group.
>
> Examine the existing code and identify the files that will need to change.
>
> The feature should allow a group to be closed and reopened. When a group is closed, users should not be able to create, edit, or delete expenses.
>
> Help me develop a feature plan that follows the assignment requirements.
>
> Include:
> - 3–5 functional requirements with Given/When/Then acceptance criteria.
> - One nonfunctional requirement.
> - Out-of-scope functionality.
> - Database changes and migration name.
> - tRPC procedures and input validation.
> - UI changes.
> - A sequence diagram showing UI, tRPC, and Prisma interactions.
>
> Create docs/final/feature-plan.md and design/final/sequence.puml.
>
> Do not implement the feature yet. Make sure the plan reflects the actual existing code.

**Agent output:**
- `docs/final/feature-plan.md`
- `design/final/sequence.puml`
- List of affected application files.
- Proposed database, API, and UI design.

## 3. Independent Review Agent – Reviewing the Plan

**Tool:** Claude Sonnet

**My prompt:**

> I have completed the initial feature plan and architecture diagrams for my CIS 285 project.
>
> I want you to independently review these documents before implementation.
>
> Compare the diagrams and feature plan against the actual source code.
>
> Check:
> 1. Whether the architecture and database diagrams are accurate.
> 2. Whether the functional requirements are clear and testable.
> 3. Whether the closed-group restrictions can be bypassed through other API procedures.
> 4. Whether the proposed database changes make sense.
> 5. Whether there are any concurrency or consistency issues.
>
> Give me a prioritized list of improvements. Do not rewrite the entire project or start implementation.

**Agent output and revisions:**

The review identified 12 suggestions. Ten were incorporated into the planning documents.

Important corrections included:
- Preventing expense deletion from bypassing the group restriction by referencing another group.
- Making the closed-group banner title exactly "Closed".
- Documenting the check-then-write concurrency risk.
- Splitting functional requirements for better testability.
- Correcting details in the PlantUML diagrams.

Two suggestions were not applied, with the reasons documented in the feature plan.

## 4. Implementation Agent – Building the Feature

**Tool:** Claude Opus 5.5

**My prompt:**

> The feature plan has been reviewed. I am ready to start implementation.
>
> Read docs/final/feature-plan.md and implement the Close a group feature according to the requirements.
>
> Follow the existing application patterns:
> - Use tRPC procedures and Zod validation.
> - Use Prisma for database operations.
> - Follow existing shadcn/ui components and styling.
> - Put UI text in messages/en-US.json.
>
> Implement the necessary database migration and make sure the server rejects expense creation, editing, and deletion when a group is closed.
>
> Add the Close and Reopen controls to the group page, a visible Closed banner, and appropriate activity entries.
>
> Also make sure recurring expenses are handled correctly for closed groups.
>
> Do not modify existing migrations or .devcontainer/. Avoid unrelated changes.

**Follow-up prompt:**

> Review the implementation against every functional requirement in the feature plan. Check for missing server-side restrictions, incorrect error handling, and any ways users could still modify a closed group.
>
> Fix any issues you find without changing unrelated application functionality.

**Agent output:**

- Added `Group.closedAt`.
- Added `CLOSE_GROUP` and `REOPEN_GROUP` activity types.
- Created migration `20261210212055_add_group_closing`.
- Added `groups.close` and `groups.reopen` procedures.
- Added server-side restrictions to expense creation, editing, deletion, and group updates.
- Added recurring-expense handling.
- Added Close/Reopen controls and confirmation.
- Added the Closed banner, toast notifications, and activity entries.

## 5. Testing Agent – Unit Tests and Demo Data

**Tool:** Claude Opus 5.5

**My prompt:**

> The feature has been implemented. Now I want to focus on testing and preparing the required demo data.
>
> Write at least three meaningful Jest unit tests for the new functionality.
>
> Test:
> - Successfully closing and reopening a group.
> - Rejecting expense modifications when a group is closed.
> - Invalid requests and appropriate server errors.
>
> Add an idempotent seed:demo script that creates a group with ID final-demo, three participants, and several expenses demonstrating the feature.
>
> Make sure running the seed script multiple times does not create duplicate data.
>
> Run npm test and npm run check-types. Fix any errors introduced by the implementation.
>
> Update the feature plan with a Test results table showing each requirement, the test performed, and its actual result.

**Agent output:**

- Added 17 new Jest tests across two test files.
- Added `src/scripts/seed-demo.ts`.
- Added the `seed:demo` package script.
- Updated the feature plan with test results.

**Testing results:**

- Baseline tests before implementation: 510 passed.
- Final tests after implementation: 544 passed.
- Type checking: passed.
- Demo seed script: successfully executed twice.

## 6. Debugging and Integration

**Tool:** Claude Opus 5.5

During integration, I asked the coding assistant to investigate several issues.

**Representative prompts:**

> The PlantUML data model diagram appears to be missing some fields. Check the rendered diagram against the Prisma schema and correct anything that is missing.

> Prisma modified the existing migration lock file when generating the new migration. Restore the original file without affecting the new migration.

> Jest is having problems with the ESM-only superjson dependency and the @/ import alias in mocks. Investigate the existing test configuration and fix the new tests without unnecessarily changing the application configuration.

> Check the demo seed script and make sure it follows the existing project's database seeding patterns and remains idempotent.

**Corrections made:**
- Fixed PlantUML rendering issues.
- Restored the original migration lock file.
- Adjusted Jest mocking and module handling.
- Used the existing PostgreSQL approach for the demo seed.
- Resolved Codespace access and Git authentication issues.
- Fixed port-forwarding issues after restarting the development server.

## 7. Final Review Agent – Verification and Delivery

**Tool:** Claude Opus 5.5

**My prompt:**

> Review the completed project against the CIS 285 final project instructions.
>
> Check that all required documentation, diagrams, migration files, tests, and demo scripts are present.
>
> Verify that the feature works and that the tests and type checks pass.
>
> Make sure the README includes the required CIS 285 Final Project section, instructions for trying the feature, and credit to the original Spliit project.
>
> Complete the GitHub delivery process by pushing the feature branch, creating a pull request into main, and merging it.
>
> Finally, verify the application using a completely new Codespace created from main. Do not assume that the original development Codespace proves the application will work for grading.

**Agent output and final verification:**

- Feature branch: `feature/aalkatab-final`.
- Pull request #2: merged into `main`.
- Repository: `cis285-final-aalkatab`.
- Fresh Codespace created from `main`.
- Database migration applied successfully.
- Demo group available at `/groups/final-demo`.
- Application started successfully.
- Final Jest tests: 544 passed.
- Type checking: passed.
- Feature manually tested in the browser.

The fresh Codespace initially returned HTTP 502 on port 3000. Re-forwarding port 3000 resolved the issue, following the troubleshooting instructions in the starter assignment.

---

## 8. Final Status

The implementation, architecture diagrams, feature plan, database migration, tests, demo seed script, README updates, and GitHub pull request have been completed.

The remaining task is to record the required 3–5 minute demonstration video. I will handle the recording and submission myself.
