# CogniShelf — Architecture & Product Planner

> **Purpose:** The canonical planning workspace for the overall CogniShelf platform. This document records ideas, proposals, approved decisions, open questions, dependencies, and roadmap changes as the platform evolves.
>
> **Planning rule:** Brainstorming does not equal approval. Nothing moves into **Approved decisions** until the user explicitly approves it.

Last updated: 2026-11-14

## 1. Product vision

CogniShelf is intended to become a cohesive personal knowledge and research ecosystem—not simply a collection of unrelated library applications.

The long-term direction is to let a person collect, organize, read, connect, retrieve, and learn from information across different content libraries through one consistent platform.

## 2. Product structure

The following product names and module responsibilities have been established:

| Product / module | Responsibility | Status |
|---|---|---|
| **CogniShelf** | Parent platform and shared application experience | Established |
| **Shelfmark** | Web Library: bookmarks, websites, and online resources | Established |
| **Papertrail** | Research Library: academic papers and research tracking | Established |
| **Leafmark** | Books Library: books and reading progress | Established |
| **Knowledge Hub** | Future unified search, cross-library connections, and AI research assistant | Planned; scope to be designed |

The module names and broad responsibilities are established; detailed boundaries, APIs, data ownership, and implementation choices remain to be designed unless explicitly approved below.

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

- Existing application: research-paper library and reading tracker.
- Backend: Node.js with CommonJS and Express.
- Persistence: MongoDB with Mongoose.
- Identity/session-related implementation includes Google OAuth / Passport and Express sessions.
- Existing code references a shared session configuration and Mongo-backed session storage.
- The repository contains domain models and services for papers and user-paper records, alongside API and frontend code.
- Existing documentation includes deployment, academic classification, metadata comparison, and migration material.

**Audit boundary:** This baseline is based on repository files surfaced through the connected GitHub integration. It is not yet a complete codebase or infrastructure audit. Production configuration, deployed services, database contents, OAuth console settings, and operational costs have not been independently verified here.

## 5. Proposed high-level architecture

The following is a working hypothesis for discussion—not an approved implementation design.

```text
                         CogniShelf
                 Shared platform experience
                            |
       +--------------------+--------------------+
       |                    |                    |
   Shelfmark             Papertrail            Leafmark
   Web Library          Research Library       Books Library
       |                    |                    |
       +--------------------+--------------------+
                            |
                      Knowledge Hub
            Unified search / connections / AI
                            |
              Shared platform capabilities
       Identity | User profile | Preferences | APIs
                            |
            Persistence and integration adapters
```

Key questions still to resolve:
- Whether the modules are separate deployable applications, packages within a monorepo, or modular domains in one application.
- How shared identity and authorization are exposed to modules.
- Which entities are shared and which remain module-owned.
- How cross-library links and unified search work without tightly coupling module databases.
- How AI retrieval, embeddings, indexing, and user-controlled data access are organized.
- What deployment topology is appropriate at each growth stage.

## 6. Approved architectural decisions

Only explicitly approved decisions belong here. Each entry should include its date and relevant rationale.

| ID | Decision | Date | Rationale / constraints |
|---|---|---|---|
| D-001 | CogniShelf is the parent platform; Shelfmark, Papertrail, and Leafmark are its library modules; Knowledge Hub is the planned cross-library layer. | 2026-11-14 | Established product structure. |
| D-002 | CogniShelf should own shared identity/authentication rather than each integrated module independently owning a duplicate identity system. | 2026-11-14 | Consistent with the platform-level ownership principle. |

## 7. Proposals under discussion

No detailed technical proposal has been approved in this section yet. Add proposals here with:
- **ID and title**
- Problem being solved
- Proposed approach
- Alternatives considered
- Benefits and trade-offs
- Dependencies and migration impact
- Open questions
- Status: Draft / Under discussion / Accepted for evaluation / Rejected

## 8. Open architecture questions

Initial questions to investigate, not decisions:

1. **Repository strategy:** Keep the existing repository and add modules, use a monorepo, or maintain separate repositories with versioned integration contracts?
2. **Application topology:** Modular monolith first, independently deployed modules, or a staged hybrid?
3. **Identity boundary:** Define the CogniShelf identity provider, session ownership, module authorization, and service-to-service trust model.
4. **Data ownership:** Define canonical user IDs, module-owned records, shared metadata, and cross-library relationship records.
5. **Knowledge Hub:** Decide on indexing, search, embeddings, retrieval, permissions, and deletion propagation.
6. **API strategy:** Define internal module interfaces, public APIs (if any), versioning, and event/webhook needs.
7. **Infrastructure:** Choose hosting, background jobs, object/file storage, observability, backups, and environment strategy.
8. **AI strategy:** Establish provider abstraction, BYOK handling, local model support, cost controls, and data privacy boundaries.

## 9. Product and delivery sequence

Current intended order:

1. Complete Shelfmark as a development-complete, integration-ready module.
2. Integrate Shelfmark into CogniShelf as the Web Library.
3. Build Leafmark as the Books Library.
4. Establish cross-library relationships and unified retrieval through Knowledge Hub.

Papertrail is the existing research-library foundation. Its integration and evolution should be considered in the overall platform design without destabilizing the working application.

This is a directional sequence; detailed milestones, estimates, and dependencies are pending.

## 10. Change log

| Date | Change |
|---|---|
| 2026-11-14 | Created the overall CogniShelf architecture and product planning document. Recorded the established module names, guiding principles, repository baseline, initial architecture hypothesis, approved high-level decisions, open questions, and delivery direction. |

## 11. How this document is maintained

- **Brainstorm:** Capture ideas in Proposals under discussion. Do not silently convert them into decisions.
- **Evaluate:** Record alternatives, trade-offs, dependencies, risks, and migration impact.
- **Approve:** When the user explicitly approves a proposal, move the finalized wording into Approved architectural decisions and update affected sections.
- **Revise:** If an approved decision changes, preserve the old decision in the change log and document the replacement and reason.
- **Implement:** Update delivery status only when implementation evidence is available; planning approval is not implementation completion.
- **Sync:** After each requested planning update, commit the complete revised document to this repository and report the exact file path and commit result.
