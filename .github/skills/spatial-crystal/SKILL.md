---
name: spatial-crystal
description: Design, build, restyle or review responsive web interfaces in Spatial Crystal style. Use when requested explicitly or when the page suits 行政管理、報名表單、行程、文件與知識庫.
---
# Spatial Crystal / 空間水晶

Use this skill for frontend design and implementation, not to change backend behavior.

1. Read [DESIGN.md](DESIGN.md), [quality rules](references/quality.md), and [tokens](assets/tokens.json). Inspect existing project and preserve real data, stack and behavior.
2. State audience, key task, density and selected material. Prefer 行政管理、報名表單、行程、文件與知識庫. If user explicitly requests another style, honor it.
3. Implement shared semantic tokens using [CSS reference](assets/tokens.css); adapt to the existing stack. Do not import remote scripts or assets without need and permission.
4. Establish four semantic layers, not four blur filters. 以暖白霧面水晶為主，內容區克制，導覽懸浮；表格採穩定實色底。
5. Build meaningful layout and complete interactive states, responsive and accessible. User parameters are visual defaults; contrast, usability and reduced motion override them where needed.
6. Review against quality.md; use browser screenshots and functional tests when available, report untested items.
7. Deliver working code and explain any token deviations. See [sources](references/sources.md) for provenance.
