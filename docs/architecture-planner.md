# CogniShelf — Architecture & Product Planner

> **Purpose:** The canonical planning workspace for the overall CogniShelf platform. This document records ideas, proposals, approved decisions, open questions, dependencies, and roadmap changes as the platform evolves.
>
> **Planning rule:** Brainstorming does not equal approval. Nothing moves into **Approved decisions** until the user explicitly approves it.

Last updated: 2026-11-16 (updated with D-010)

## 1. Product vision

CogniShelf is intended to become a cohesive personal knowledge and research ecosystem—not simply a collection of unrelated library applications.

The long-term direction is to let a person collect, organize, read, connect, retrieve, and learn from information across different content libraries through one consistent platform.

## 2. Product structure

The following product names and module responsibilities have been established:

| Product / module | Responsibility | Status |
|---|---|---|
| **CogniShelf** | Parent platform and shared application experience | Established |
| **Links** | Web Library: bookmarks, websites, and online resources | Established |
| **Papers** | Research Library: academic papers and research tracking | Name approved; product scope being defined |
| **Books** | Books Library: books and reading progress | Name approved; product scope to be defined |
| **Notes** | Personal notes, Markdown documents, LaTeX/academic writing projects, and connected knowledge | Name and expanded capability requirements approved; implementation to be designed |
| **Knowledge Hub** | Distinct learning environment for AI-generated curricula, lessons, assessments, examinations, revision, and learner progress/mastery | Learning-environment role and assessment direction approved; detailed scope and implementation to be designed |

**Knowledge Hub naming and boundary clarification:** D-005 originally retired Knowledge Hub as a standalone module name when Notes was selected as the personal-notes module. The later approved direction (D-010) restores **Knowledge Hub** as the name of a distinct learning environment—not as a replacement for Notes and not as one of the four resource libraries. Notes remains the personal-notes workspace. Knowledge Hub owns learning-specific records such as curricula, lessons, assessment attempts, examination results, revision plans, and learner progress. The four libraries remain Links, Papers, Books, and Notes.

The module names and broad responsibilities are established; detailed boundaries, APIs, data ownership, and implementation choices remain to be designed unless explicitly approved below.

**Naming note:** “Papers,” “Books,” and “Notes” are intentionally simple and descriptive names for modules within the CogniShelf ecosystem. Their use does not imply exclusive standalone trademark rights. Before commercial trademark filing or expansion into additional markets, conduct professional clearance for the relevant goods and services.

## 3. Guiding architectural principles

These are planning principles to validate and refine as architecture decisions are made:

1. **One ecosystem:** Modules should integrate into CogniShelf rather than become disconnected products.
2. **Clear ownership:** Shared platform capabilities should have one authoritative owner; domain-specific data and workflows should remain with their owning modules.
3. **Avoid duplication:** Do not independently reimplement identity, authentication, user management, or other shared capabilities inside every module.
4. **Incremental delivery:** Prefer a modular architecture that can evolve without premature microservices or infrastructure complexity.
5. **Cost-conscious engineering:** Prefer open-source technologies, free/low-cost infrastructure, and local or BYOK AI options where practical.
6. **Security and privacy by design:** Preserve user isolation, least privilege, secure sessions, safe integrations, and transparent data handling.
7. **Integration-ready modules:** A module may be developed independently, but its contracts and dependencies should support later integration into the parent platform.

## 4. Current implementation baseline

This section records observations from the existing [ArunS907/cognishelf](https://github.com/ArunS907/cognishelf) repository. It is a snapshot of the current implementation, not a commitment to retain every technology indefinitely.

- Existing application: research-paper library and reading tracker, now named **Papers** within the CogniShelf product ecosystem.
- Backend: Node.js with CommonJS and Express.
- Persistence: MongoDB with Mongoose.
- Identity/session-related implementation includes Google OAuth / Passport and Express sessions.
- Existing code references a shared session configuration and Mongo-backed session storage.
- The repository contains domain models and services for papers and user-paper records, alongside API and frontend code.
- Existing documentation includes deployment, academic classification, metadata comparison, and migration material.

**Links module preservation and publication status (2026-11-16):** Links is preserved in its own private GitHub repository: [ArunS907/links](https://github.com/ArunS907/links), default branch `main`. The published merge commit is `20293d08b9b754341be6feacead16c8c5c955edf`; its tree contains 217 files and is identical to the verified preservation commit's tree. The preservation commit is `a1dfaf832415a3e9d61796cfaff5de038aff490c`. The original 17 local commits and the remote's initial commit are retained in the merged history. Publication used a normal fast-forward push; no force-push or history rewriting was used.

**Verification reported at publication:** backend tests 340/340 passed; UI tests 197/197 passed; configuration validation 22/22 passed; secret scan covered 217 files with no genuine secrets found. An independent clone confirmed the published repository contents. The local working tree was reported clean and synchronized with remote `main`.

**Scope boundary:** This records the Links preservation/publication milestone only. It does not mean Links has been integrated into CogniShelf, deployed, migrated, or otherwise changed operationally. Integration remains deferred under D-007.

**Audit boundary:** The wider CogniShelf baseline is based on repository files surfaced through the connected GitHub integration. It is not yet a complete codebase or infrastructure audit. Production configuration, deployed services, database contents, OAuth console settings, and operational costs have not been independently verified here.

## 5. Proposed high-level architecture

The following is a working hypothesis for discussion—not an approved implementation design.

```text
                         CogniShelf
                 Shared platform experience
                            |
       +--------------------+--------------------+--------------------+
       |                    |                    |                    |
     Links                Papers               Books                Notes
   Web Library          Research Library     Books Library       Personal Notes
       |                    |                    |                    |
       +--------------------+--------------------+--------------------+
                            |
               Shared platform capabilities
       Identity | User profile | Search | Connections | APIs
                            |
            Persistence and integration adapters
```

Key questions still to resolve:
- Whether the modules are separate deployable applications, packages within a monorepo, or modular domains in one application.
- How shared identity and authorization are exposed to modules.
- Which entities are shared and which remain module-owned.
- How cross-library links and unified search work without tightly coupling module databases.
- Whether cross-library retrieval and AI capabilities belong to the shared platform layer, Notes, or both.
- How AI retrieval, embeddings, indexing, and user-controlled data access are organized.
- What deployment topology is appropriate at each growth stage.

## 6. Approved architectural decisions

Only explicitly approved decisions belong here. Each entry should include its date and relevant rationale.

| ID | Decision | Date | Rationale / constraints |
|---|---|---|---|
| D-001 | CogniShelf is the parent platform; Links, Papers, and Books are its library modules; Notes is the personal-notes module. | 2026-11-14 | Established product structure, updated by D-005; Links is the finalized name for the Web Library. |
| D-002 | CogniShelf should own shared identity/authentication rather than each integrated module independently owning a duplicate identity system. | 2026-11-14 | Consistent with the platform-level ownership principle. |
| D-003 | The research-paper tracker module is named **Papers**. | 2026-11-16 | Explicitly selected for simplicity. Use as the module name within CogniShelf; standalone trademark exclusivity is not assumed. |
| D-004 | The Books Library module is named **Books**. | 2026-11-16 | Explicitly selected for simplicity; replaces the previously proposed name Leafmark. |
| D-005 | Retire **Knowledge Hub** as a standalone product/module and replace it with **Notes** as the personal-notes module. | 2026-11-16 | Explicitly selected. Cross-library search, connections, and AI capabilities remain relevant, but their architectural placement is not yet decided. |
| D-006 | Notes must support Markdown files and Overleaf-like LaTeX academic-writing capabilities. | 2026-11-16 | Explicitly requested. This establishes product capability requirements, not a decision to adopt Overleaf or any specific editor/compiler implementation. |
| D-007 | Develop Papers, Links, Books and Notes independently to completion while making each integration-ready from day one; validate shared integration contracts before building the CogniShelf AI parent; build the parent before connecting the real child applications; then integrate the children through those contracts. | 2026-11-16 | Explicitly approved. This preserves independent product development while preventing late integration rework. It does not require immediate integration or premature microservices. |
| D-008 | Use each user's own Google Drive as CogniShelf's primary storage location for user content and files. MongoDB may be retained for metadata and other application data where appropriate; its exact responsibilities remain to be designed. | 2026-11-16 | Explicitly approved to reduce CogniShelf-owned storage costs and use user-owned Drive storage. This establishes the primary content/file-storage direction, not a decision to remove MongoDB. It does not approve implementation, migration, a specific Drive folder/API design, or the final MongoDB data boundary. |
| D-009 | Preserve and maintain the completed Links module in its own private GitHub repository, `ArunS907/links`, with `main` as its published branch. | 2026-11-16 | Explicitly approved through creation of the repository and authorization to publish the verified project. This is a concrete repository decision for Links only; it does not settle the repository strategy for Papers, Books, Notes, or the overall CogniShelf platform. Links remains independently developed and integration-ready; CogniShelf integration is deferred under D-007. |
| D-010 | Knowledge Hub is a distinct learning environment, separate from Notes and the four resource libraries. Its approved assessment direction includes AI-generated chapter quizzes (20 questions by default), comprehensive semester examinations, a dedicated examination experience, prompt results with feedback, and learning progress/mastery tracking. | 2026-11-16 | Explicitly approved as a product capability direction. Notes remains the personal-notes workspace; Knowledge Hub owns learning-specific curricula, lessons, assessment attempts, examination results, revision and learner-progress records. This supersedes the Knowledge Hub retirement in D-005 only with respect to the learning-environment name and role; it does not reverse the selection of Notes. Detailed grading policy, exam formats, pass thresholds, question-bank design, security controls, and implementation remain to be designed. |

## 7. Proposals under discussion

### P-001 — CogniShelf Notes: connected knowledge workspace and hybrid open-source strategy

- **User-selected product scope:** Connected Knowledge Workspace. Notes should support quick capture and longer-form writing, with organization, links/backlinks, and relationships between notes. It should be designed to become part of a wider connected knowledge system.
- **User-selected reuse strategy:** Hybrid. Reuse suitable open-source libraries/components and proven patterns, but build the CogniShelf product experience, domain model, APIs, authentication boundary, and integration layer natively. Do not adopt an entire notes application by default.
- **Candidate application repositories inspected:**
  - [Memos](https://github.com/usememos/memos): MIT; Go backend, React/TypeScript frontend, SQL persistence and API/MCP integrations. Useful reference for capture, editor packages and API patterns. Its timeline-first product model and separate Go/SQL backend make wholesale adoption a poor fit for the existing Node/Express/MongoDB baseline.
  - [flatnotes](https://github.com/dullage/flatnotes): MIT; Python/FastAPI backend and Markdown-file storage. Useful reference for portable Markdown files, search, tags and wiki links. Its deliberately minimal product scope and separate Python backend make it a reference rather than a direct foundation.
  - [Papyra](https://github.com/lyfie-org/papyra): GPL-3.0; .NET API, React frontend and a separate collaboration service. Strong product reference for note cards, attachments, history, offline use and collaboration. GPL-3.0 obligations and stack divergence make direct code adoption unattractive unless separately approved after legal review.
  - [SilverBullet](https://github.com/silverbulletmd/silverbullet): MIT; Rust backend and TypeScript/Preact frontend. Strong reference for Markdown pages, bidirectional links, queries and extensibility. Its architecture is not a natural drop-in for CogniShelf.
  - [TriliumNext](https://github.com/TriliumNext/Trilium): AGPL-3.0; TypeScript-based client/server workspace. Useful reference for hierarchical notes and rich note relationships. AGPL-3.0 network-use obligations and product complexity make it unsuitable as the default code base.
  - [AFFiNE](https://github.com/toeverything/AFFiNE): mixed licensing. The repository's top-level license distinguishes MIT-licensed portions from backend server code under an Enterprise Edition license with production subscription conditions; other components have their own licenses. Study its workspace UX, but do not assume the whole repository is freely reusable.
- **Editor/component candidates:**
  - [Tiptap](https://github.com/ueberdosis/tiptap): leading candidate for a custom rich-text editor. Its open-source core is MIT-licensed, headless and framework-agnostic, with an extension model. Advanced capabilities may be paid or separately licensed; verify each package before adoption.
  - [BlockNote](https://github.com/TypeCellOS/BlockNote): alternative for a Notion-style block editor. Core is MPL-2.0 and can be used in commercial/closed-source applications subject to MPL conditions; XL packages are GPL-3.0 or commercially licensed. React-first integration is a consideration.
  - [TOAST UI Editor](https://github.com/nhn/tui.editor): MIT and supports Markdown/WYSIWYG, but the repository was archived on 2026-09-02. Do not select it as the default editor for a new long-lived product without a compelling reason.
- **Preliminary technical direction:** Prefer a CogniShelf-native Node.js/Express/MongoDB Notes domain. Evaluate Tiptap first as an editor component, with BlockNote as an alternative. Keep note storage and application APIs independent of the editor so the editor can be replaced later. Markdown portability should be a requirement; the canonical persisted representation and import/export strategy are still open.
- **License caution:** This is a repository-level preliminary screen, not a full software bill-of-materials or legal opinion. Transitive dependencies, editor extensions, assets, fonts, plugins and separately licensed packages must be checked before use.
- **Evaluation dimensions still required:** Data model and editor document format; Markdown round-trip fidelity; autosave and conflict handling; backlinks and graph/query model; attachment storage; search/indexing; authentication and user isolation; import/export; mobile editing; accessibility; test coverage; security posture; maintenance activity; dependency/license audit; integration effort.
- **Current status:** User has approved the connected-workspace scope and hybrid reuse strategy. The repository shortlist and Tiptap-first editor investigation are evaluation findings, not approval to adopt a specific repository or library.
- **Next step:** Build a small technical proof of concept comparing Tiptap and BlockNote in the current CogniShelf frontend, while defining a portable note schema and testing Markdown import/export. Do not fork or integrate a whole candidate application at this stage.

### P-002 — Markdown files and Overleaf-like LaTeX workspace

- **User-approved capability requirement:** Notes must support working with Markdown files and provide Overleaf-like academic-writing capabilities.
- **Markdown capability direction:** Treat Markdown as a first-class file/document format, not merely an import/export convenience. Explore creating, opening, editing source, rendering preview, organizing, linking, importing and exporting `.md` files. Preserve the original Markdown source where possible and test round-trip fidelity, front matter, code fences, tables, math, footnotes, images and relative asset links.
- **LaTeX capability direction:** Support projects rather than isolated text documents. Candidate capabilities include a multi-file project tree (`.tex`, bibliography files, images and style files), source editing with syntax highlighting, project/root-file configuration, templates, citations and bibliography management, compilation to PDF, compilation logs/errors, PDF preview, and download/export. Overleaf-like collaboration, Git integration, SyncTeX and advanced build customization are possible later-stage capabilities, not yet approved scope.
- **Editor separation:** Do not force Markdown and LaTeX into one rich-text editor. Evaluate a Markdown-aware editor/preview for Markdown and a code editor such as Monaco or CodeMirror for LaTeX source. Share Notes-level organization, project metadata, permissions, search, attachments and cross-library links where appropriate.
- **Compilation architecture and security:** LaTeX compilation executes a complex toolchain and may process untrusted project files. Do not compile arbitrary user projects inside the main CogniShelf web process. Evaluate isolated, resource-limited, short-lived or pooled compiler workers/containers with no unnecessary network access, filesystem boundaries, time/memory limits, output-size limits, and cleanup. Treat shell-escape and external package downloads as high-risk features requiring explicit policy. The deployment, cost, queueing and isolation model remains open.
- **Open-source reference:** [Overleaf Community Edition](https://github.com/overleaf/overleaf) is the direct functional reference, but its repository is AGPL-3.0. Its own README warns that Community Edition is intended for trusted-user environments and is not appropriate where user isolation is required because sandbox compiles are unavailable. This is a material security and licensing consideration; do not assume it can be embedded or deployed as-is for a multi-user CogniShelf service.
- **Alternative to investigate:** [Aldine](https://github.com/trahloff/Aldine) is a newer self-hosted LaTeX editor with Git-native projects and collaborative editing, but it is AGPL-3.0 and its maturity, isolation model, dependency/license tree and integration suitability require independent evaluation.
- **Editor candidates:** Monaco is MIT-licensed and may be suitable for source editing; CodeMirror is another candidate to evaluate. Neither provides a LaTeX compiler by itself.
- **Status:** The Markdown + Overleaf-like capability requirement is approved. The exact feature tiers, editor components, compiler infrastructure, reuse/adoption strategy and implementation sequence remain proposals/open questions. No Overleaf/Aldine adoption or compiler architecture has been approved.
- **Next evaluation:** Define a minimum viable LaTeX feature set and compare (a) integrating a suitable existing LaTeX workspace, (b) building a CogniShelf-native project UI around an isolated compiler service, and (c) a staged approach. Separately test Markdown source fidelity and editor options.

### P-003 — AI-first parent ecosystem and Knowledge Hub learning environment

- **Vision shared by the user:** Build the four child applications independently first: Papers, Links, Books and Notes. Before integrating them, build a new CogniShelf parent ecosystem from scratch. The parent is envisioned as an AI-first autonomous agent that will eventually coordinate actions across all four children. Integration follows once the parent foundation is ready.
- **Parent responsibility:** CogniShelf is the AI orchestration and interaction layer. It should understand user intent, plan tasks, select and invoke child-application capabilities, coordinate multi-step workflows, and report outcomes. It should not duplicate the four applications' domain responsibilities or become the canonical owner of their library data.
- **Autonomous knowledge-management examples:** Identify a book from a user-shared image and add it to Books with an appropriate reading status; save a shared course or article into Links and choose or suggest a collection; classify and route papers and other resources to the correct child application. The agent should use confidence and user preference rules: perform clear, low-risk actions automatically; ask clarifying questions when classification or destination is uncertain; require explicit confirmation for destructive, irreversible, sensitive or consequential actions.
- **Knowledge Hub is a distinct learning environment:** It is not one of the four child libraries and is not simply another name for Notes. Its purpose is to turn resources held in Papers, Links, Books and Notes into structured learning experiences, including curricula, learning paths, modules, lessons, objectives, assessments, quizzes, revision and progress/mastery tracking.
- **Assessment and examination experience (approved capability direction under D-010):**
  - **Chapter assessments:** After completing a chapter, the learner is offered an AI-generated quiz with 20 questions by default. The assessment should gauge understanding rather than merely test superficial recall. Question composition may include factual recall, conceptual understanding, interpretation, application and reasoning, appropriate to the subject and level. Question count and format should be configurable by curriculum/assessment policy rather than hardcoded globally.
  - **AI-generated and graded assessments:** The system should generate questions grounded in the curriculum's learning objectives and approved/source-linked learning material. Objective questions should use validated answer keys and deterministic grading wherever possible. Open-ended and constructed responses may be evaluated by an AI examiner against explicit marking rubrics, with criterion-level feedback and an indication of grading confidence. Ambiguous, disputed, or consequential grading should support review and re-evaluation; fast results must not come at the expense of reliability.
  - **Revision and mastery loop:** Results should identify strengths, misconceptions and weak learning objectives. The Hub should recommend targeted explanations, readings, practice questions or revision before another attempt. Track chapter completion separately from demonstrated understanding; reading/watching a resource does not itself prove mastery. Retry limits, mastery thresholds and progression rules remain configurable design decisions.
  - **Semester examinations:** At the end of each semester or curriculum stage, provide a comprehensive summative examination spanning the semester's learning objectives and chapters. It should assess retention and the ability to connect and apply concepts across topics, not merely repeat chapter quiz questions. Examination blueprint, duration, marks, question mix, allowed resources and retake policy remain to be designed per curriculum.
  - **Dedicated Examination Centre:** Provide a separate exam dashboard and focused exam-taking interface with instructions, syllabus/coverage, duration, timer, question navigation, save/answer state, mark-for-review, submission confirmation and accessible interaction. A timed/full-screen mode may be offered where supported, but the system must not claim secure proctoring or prevent cheating unless genuine controls exist.
  - **Prompt results and academic record:** After submission, provide immediate results when grading is complete, including total score, topic/learning-objective breakdown, explanations, rubric feedback, identified gaps and recommended next steps. Preserve exam attempts and results in a learner record/transcript with historical comparisons. Clearly distinguish automatically verified grades from AI-evaluated responses and any pending review.
  - **Integrity and quality controls:** Maintain question provenance, curriculum/objective alignment, answer-key validation, duplicate/repetition checks, difficulty calibration and assessment-version history. Use separate question pools or equivalent controls to reduce answer leakage between practice, chapter quizzes and semester exams. Do not represent CogniShelf assessments as accredited university examinations or official institutional credits.
- **Ownership boundary:** Knowledge Hub owns curriculum structures, lesson/learning-objective relationships, question banks or generated question records, assessment definitions, learner attempts, grading artifacts, exam results, revision plans and mastery/progress state. Child libraries remain canonical owners of the underlying books, papers, links and notes; Knowledge Hub references those resources through stable identifiers and provenance rather than copying them as canonical content.
- **AI-generated curriculum workflow:** A user states a learning goal (for example, learning neuroscience). The agent clarifies starting level, target depth and study constraints where needed; researches relevant resources from the internet; evaluates and selects books, papers, courses, articles and other materials; routes or links those resources into the appropriate child libraries; drafts a structured curriculum with prerequisites, learning objectives and assessments; presents it to the user for review; and, only after approval, creates/publishes the curriculum in Knowledge Hub.
- **Resource integrity:** Prefer references to canonical resources in the child libraries rather than duplicating their content into Knowledge Hub. Curriculum items should preserve source attribution, provenance, resource identifiers/links and the relationship to the originating library item. The curriculum should distinguish resource completion (e.g. a chapter was read) from demonstrated understanding (e.g. assessment passed).
- **Knowledge Hub capabilities to explore:** Curriculum and course builder; hierarchical learning paths and modules; resource-linked lessons; notes and study material; quizzes and question banks; flashcards and spaced revision; formative and summative assessments; prerequisite tracking; learner progress; mastery criteria; recommendations and adaptive sequencing. These are vision-level capabilities, not a finalized MVP scope.
- **Architecture implications:** The parent needs stable, permission-scoped APIs/tool contracts for all four children, an agent orchestration layer, task state and audit history, resource identity/deduplication, provenance, user preferences and approval policies. Knowledge Hub needs its own learning-domain model and progress/assessment records. The parent agent should coordinate Knowledge Hub creation and learning workflows without conflating the agent with the learning product itself.
- **Safety and reliability:** Agent autonomy must be bounded by explicit permissions, scoped tool access, user confirmation policies, idempotent operations, duplicate detection, action logs, undo/recovery where possible, and clear reporting of completed versus failed actions. External research must distinguish verified source metadata from model-generated summaries and must not claim resources were added unless the child API confirms success.
- **Approved development strategy (D-007):** (1) Independently complete Papers, Links, Books and Notes while making each integration-ready from day one; (2) define and validate common integration contracts and test them with mocks/simulators, without integrating the real applications; (3) build the CogniShelf AI parent from scratch and test its orchestration against simulated child tools; (4) integrate the real child applications one at a time through the validated contracts; (5) build/connect Knowledge Hub as the distinct learning environment and enable agent-generated curricula. This sequence is the approved strategic direction; detailed milestones and the exact timing of Knowledge Hub foundations remain open.
- **Integration-readiness baseline:** Each child should document its API contract, identity mapping, authorization model, domain-data ownership, stable resource identifiers, metadata conventions, relevant events/change notifications, automated core-workflow tests, export/backup and recovery approach, and mock parent-agent interactions. These are readiness requirements to refine per application, not a mandate to implement every possible platform feature before launch.
- **Architecture recommendation:** Start with modular boundaries and well-defined interfaces. Do not adopt microservices solely for the sake of future integration. Deployment topology (separate applications, packages, or a staged hybrid) remains an implementation decision to make based on operational needs.
- **Status:** The overall development strategy and Knowledge Hub assessment/examination capability direction are approved. Specific agent frameworks, model providers, infrastructure, final API schemas, autonomy permissions, detailed Knowledge Hub MVP scope, grading policy, question-bank design, exam security model, pass thresholds and implementation details remain undecided.
- **Open questions:** Should Knowledge Hub be built before or alongside the parent? Does it need standalone access independent of agent-generated curricula? What is the curriculum/resource/progress data model? How will assessment quality and answer validation work? What user-level autonomy settings are required? How will child APIs handle cross-module transactions, retries and duplicate prevention? What are the hosting and cost implications of isolated tools and AI inference?

## 8. Open architecture questions

Initial questions to investigate, not decisions:

1. **Repository strategy:** Links now has its own private repository under D-009. The repository strategy for Papers, Books, Notes, shared contracts, and the overall CogniShelf parent remains open; decide whether those should use the existing CogniShelf repository, a monorepo, separate repositories, or a staged hybrid.
2. **Application topology:** Modular monolith first, independently deployed modules, or a staged hybrid?
3. **Identity boundary:** Define the CogniShelf identity provider, session ownership, module authorization, and service-to-service trust model.
4. **Data ownership:** Define canonical user IDs, module-owned records, shared metadata, and cross-library relationship records.
5. **Notes data model:** Decide on canonical content format, note hierarchy, tags, links/backlinks, attachments, revisions, and deletion semantics.
6. **Cross-library intelligence:** Decide where unified search, backlinks/relationships, embeddings, retrieval, permissions, and deletion propagation live now that Knowledge Hub is no longer a standalone module.
7. **API strategy:** Define internal module interfaces, public APIs (if any), versioning, and event/webhook needs.
8. **Infrastructure:** Choose hosting, background jobs, observability, backups, and environment strategy. The approved storage direction is user-owned Google Drive for primary content/file storage (D-008); determine Drive API permissions, folder organization, quotas/rate limits, sync/cache behavior, recovery/export, and the precise boundary between Drive content and MongoDB metadata/application data.
9. **AI strategy:** Establish provider abstraction, BYOK handling, local model support, cost controls, and data privacy boundaries.

## 9. Product and delivery sequence

**Approved strategic sequence (D-007):**

1. Independently complete Papers, Links, Books and Notes while making each module integration-ready from day one.
2. Define and validate shared integration contracts using mocks/simulators; do not integrate the real child applications during this contract-validation stage.
3. Build the CogniShelf AI parent and test its orchestration against simulated child tools.
4. Integrate the real child applications incrementally, one at a time, through the validated contracts.
5. Build/connect Knowledge Hub as the distinct learning environment and enable agent-generated curricula.

**Current Links status:** Links is development-complete for its current accepted scope, preserved in the private repository recorded under D-009, and published on `main`. It is integration-ready but is not yet integrated into CogniShelf. Do not treat repository publication as authorization to begin integration.

Papers remains the existing research-library foundation. Its evolution should be considered in the overall platform design without destabilizing the working application.

Detailed milestones, estimates, and dependencies remain pending. The older directional idea of integrating Links immediately before completing the other modules is superseded by the approved D-007 sequence.

## 10. Change log

| Date | Change |
|---|---|
| 2026-11-14 | Created the overall CogniShelf architecture and product planning document. Recorded the established module names, guiding principles, repository baseline, initial architecture hypothesis, approved high-level decisions, open questions, and delivery direction. |
| 2026-11-16 | Approved **Papers** as the simple name for the Research Paper Tracker module. Updated the product structure, architecture diagram, approved decisions, and references to the existing research-library foundation. Added a naming note clarifying that standalone trademark exclusivity is not assumed. |
| 2026-11-16 | Approved **Books** as the simple name for the Books Library module, replacing the proposed name Leafmark. Updated the product structure, architecture diagram, approved decisions, and delivery sequence. |
| 2026-11-16 | Retired **Knowledge Hub** as a standalone module and approved **Notes** as its replacement product/module. Preserved cross-library search, connections, and AI as future platform capabilities with ownership still to be decided. Added an open-source Notes foundation research proposal and initial candidate shortlist. |
| 2026-11-16 | User selected the connected knowledge workspace scope and hybrid open-source reuse strategy for Notes. Expanded P-001 with repository-level stack/license findings, editor candidates, a preliminary Tiptap-first evaluation direction, and a proof-of-concept next step. No codebase or editor was approved for adoption. |
| 2026-11-16 | Approved the requirement for Notes to support Markdown files and Overleaf-like LaTeX academic writing. Added D-006 and P-002 covering Markdown source/preview workflows, multi-file LaTeX projects, compilation/PDF preview, editor separation, security isolation, and open-source references. No specific editor, compiler architecture, or Overleaf adoption was approved. |
| 2026-11-16 | Captured the user's broader AI-first CogniShelf vision in P-003: independently complete the four child applications, build the parent agent before integration, then connect the children; define Knowledge Hub as a separate AI-managed learning environment for approved curricula, assessments and progress. Recorded autonomy guardrails, resource provenance, architecture implications and open questions. |
| 2026-11-16 | Approved D-007: independently complete all four child applications while designing for integration from day one; define and validate integration contracts using mocks; build the CogniShelf AI parent before integrating the real children; then integrate incrementally and develop Knowledge Hub as the learning environment. Added a child integration-readiness checklist and clarified that microservices are not a prerequisite. |
| 2026-11-16 | Approved D-008: user-owned Google Drive is the primary storage location for CogniShelf content and files; MongoDB may remain for metadata and other application data. Recorded the storage direction while leaving Drive integration, migration, and the exact MongoDB responsibility boundary unapproved and deferred for later design. |
| 2026-11-16 | Approved and completed the separate private repository preservation for Links (D-009). Published the complete 217-file project to `ArunS907/links`; retained the original local history and remote initial commit; verified the published tree against the preservation commit; recorded backend 340/340, UI 197/197, configuration 22/22, and secret-scan results. Clarified that Links remains unintegrated and that the overall repository strategy for other modules remains open. Reconciled the delivery sequence with D-007 so immediate Links integration is no longer presented as the next step. |
| 2026-11-16 | Approved D-010 and expanded P-003 to establish Knowledge Hub as a distinct learning environment alongside (not instead of) Notes. Recorded the assessment lifecycle: 20-question-by-default chapter quizzes, AI-generated questions, validated deterministic grading for objective items, rubric-based AI evaluation for constructed responses, targeted revision/mastery loops, comprehensive semester examinations, a dedicated Examination Centre, prompt results and a persistent learner assessment record. Added quality, provenance, grading-confidence, review, exam-integrity and non-accreditation boundaries. Detailed policies and implementation remain open. |

## 11. How this document is maintained

- **Brainstorm:** Capture ideas in Proposals under discussion. Do not silently convert them into decisions.
- **Evaluate:** Record alternatives, trade-offs, dependencies, risks, and migration impact.
- **Approve:** When the user explicitly approves a proposal, move the finalized wording into Approved architectural decisions and update affected sections.
- **Revise:** If an approved decision changes, preserve the old decision in the change log and document the replacement and reason.
- **Implement:** Update delivery status only when implementation evidence is available; planning approval is not implementation completion.
- **Sync:** After each requested planning update, commit the complete revised document to this repository and report the exact file path and commit result.
