# KlikGo delivery service — use case diagram (live demo)

Presentation-grade UML use case diagram for stakeholder demos. 16:9, KlikGo brand colours, Inter.
Lives in `docs/diagrams/use-case/`.

| File | What it is |
|---|---|
| `use-case-diagram.png` | 4800×2700 PNG (2× a 2400×1350 16:9 frame) |
| `use-case-diagram.svg` | Editable vector, same layout |
| `use-case-diagram.puml` | PlantUML listing of the same actors, use cases and relationships |
| `generate_usecase_diagram.py` | Layout source that renders the SVG and PNG |

Re-render from this directory (needs Inter, Python 3, and `rsvg-convert` from librsvg):

```bash
cd docs/diagrams/use-case
python3 generate_usecase_diagram.py
```

Use cases are taken from this repo (docs and `apps/web` routes). Pabili is drawn as optional because the feature flag is off by default.

The PNG/SVG uses one association trunk from each actor into their package so the slide stays readable; the `.puml` file lists the full actor–use-case associations if you want to regenerate a textbook PlantUML view.
