---
name: obsidian-glass
description: Design, build, restyle or review responsive web interfaces in Obsidian Glass style. Use when requested explicitly or when the page suits AI 工具、程式工具、監控、數據儀表板.
---
# Obsidian Glass / 黑曜晶體

Use this skill for frontend design and implementation, not to change backend behavior.

1. Read [DESIGN.md](DESIGN.md), [quality rules](references/quality.md), and [tokens](assets/tokens.json). Inspect existing project and preserve real data, stack and behavior.
2. State audience, key task, density and selected material. Prefer AI 工具、程式工具、監控、數據儀表板. If user explicitly requests another style, honor it.
3. Implement shared semantic tokens using [CSS reference](assets/tokens.css); adapt to the existing stack. Do not import remote scripts or assets without need and permission.
4. Establish four semantic layers, not four blur filters. 煙燻黑玻璃與銀色局部光源；密集資訊採低反射表面，不以霓虹裝飾。
5. Build meaningful layout and complete interactive states, responsive and accessible. User parameters are visual defaults; contrast, usability and reduced motion override them where needed.
6. Review against quality.md; use browser screenshots and functional tests when available, report untested items.
7. Deliver working code and explain any token deviations. See [sources](references/sources.md) for provenance.
