# VLSI career pathfinder

A static web app that helps ECE/VLSI students decide what to learn, build and practise next for a specific semiconductor role. No build step, no account, no backend.

## Run it locally

Browsers block `fetch()` of the `data/` files when `index.html` is opened straight from disk, so serve the folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. Any static host works too (GitHub Pages, Netlify, a college server).

## What's inside

| Path | Contents |
|---|---|
| `index.html` | Page shell and styles |
| `app.js` | Routing, views, 3D chip renderer (canvas, no libraries), planner, assessment |
| `data/domains-a.json`, `data/domains-b.json` | Foundations + 9 roles: work description, coursework gap, posting skills with sources, laptop vs lab, evidence, "Can you do this?" checks, 5 milestones each |
| `data/projects.json` | 14 project briefs with milestones, edge cases, debugging challenge, evidence, role "lenses" |
| `data/resources.json` | 56 resources with cost labels (free / paid / university) |
| `data/careers.json` | Postings with status + check date, employers, hiring timeline, 27 original practice questions |
| `data/chip.json` | Conceptual SoC blocks, positions and per-role contributions by design stage |
| `data/compare.json` | Key-difference notes for similar-sounding roles |
| `data/glossary.json` | Acronyms, auto-defined on first use on each page |

## Updating content

Edit the JSON and reload. Milestones refer to resources (`learn.r`, `alt`) and to other milestones (`pre`, `next`) by id; projects list prerequisite milestone ids. When adding a posting, set `status` to `open`, `past`, `unverified` or `programme` and record the check date in `statusText`.

## Known limits

- Hiring data is a small sample checked on 17 December 2026; only one posting appeared open when checked. Re-check before relying on it.
- No company-specific OT formats or interview rounds are included: no reliable public source was found.
- DFT practice uses the open-source Fault tool, and post-silicon validation uses microcontroller boards as a stand-in for first silicon.
- Progress is stored in the browser's localStorage only.
