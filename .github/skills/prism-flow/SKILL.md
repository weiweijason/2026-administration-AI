---
name: prism-flow
description: Design, build, restyle or review responsive web interfaces in Prism Flow style. Use when requested explicitly or when the page suits 活動官網、成果展、作品集、品牌首頁.
---
# Prism Flow / 稜鏡流光

Use this skill for frontend design and implementation, not to change backend behavior.

1. Read [DESIGN.md](DESIGN.md), [quality rules](references/quality.md), and [tokens](assets/tokens.json). Inspect existing project and preserve real data, stack and behavior.
2. State audience, key task, density and selected material. Prefer 活動官網、成果展、作品集、品牌首頁. If user explicitly requests another style, honor it.
3. Implement shared semantic tokens using [CSS reference](assets/tokens.css); adapt to the existing stack. Do not import remote scripts or assets without need and permission.
4. Establish four semantic layers, not four blur filters. 暖霞光譜與局部色散；主視覺可豐富，正文與轉換流程保持平靜。
5. Build meaningful layout and complete interactive states, responsive and accessible. User parameters are visual defaults; contrast, usability and reduced motion override them where needed.
6. Review against quality.md; use browser screenshots and functional tests when available, report untested items.
7. Deliver working code and explain any token deviations. See [sources](references/sources.md) for provenance.
