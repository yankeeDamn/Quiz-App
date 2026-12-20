# Phase E.1 — Study Plan student experience
Baseline: staging 16a8eb8. Presentation only; no API, migration, data, role, entitlement, content bridge or admin changes.
- Before: plain heading, scattered badges, long text/URLs, grid of day links and minimally styled tasks.
- After: shared catalogue/overview/preview hero, derived task counts, access badge, certification text badge (generic graduation icon fallback), existing server-derived progress, date-based enrollment and resume action, expandable accessible day summaries, grouped milestones, styled resource actions and task cards, responsive layout.
- Admin preview keeps read-only endpoints, no enrollment/completion controls or protected asset download. Locked days show only existing authorized summary/preview count; never fetch additional data on expansion. Day task details remain on the existing route; no new API or client-side access decisions.
- External HTTPS URLs in existing text are rendered as labelled links with hostname; no HTML injection or credentials accepted. No new remote assets, paid services or dependencies.
- CI: existing full regression suite plus isolated synthetic Study Plan browser test (mobile/desktop, admin preview, locked plan, completion). Screenshots in study-plan-ui artifact after successful run. No screenshots claimed until artifact exists.
- Staging acceptance and owner review remain required; no merge/deploy.
