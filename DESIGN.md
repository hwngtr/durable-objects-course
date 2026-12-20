# Design

The course's visual system and the rules that keep it coherent.

## Color

- **Voltage palette: graphite field, near-white ink, one acid lime accent. Never add a second accent or a light theme.**
  Why: picked from ten dark candidates. The five primitives stay in `:root`; every other color is a `color-mix` of them.

## Emphasis

- **Emphasize key sentences with `<mark>` and the accent wash, never underlines or pills.**
  Why: the strongest at-a-glance signal without turning prose into confetti.
- **Inline key terms use `<span class="term">` in the accent color, at most two per section.**
  Why: adds color highlighting alongside the wash; the cap keeps it from becoming confetti.

## Diagrams

- **Diagrams use a dot-grid plate, corner ticks, hairline geometry and exactly one focal accent.**
  Why: one or two focal points read as a technical plate instead of decoration.

## Texture

- **No page-level texture. The grid belongs to figure plates only.**
  Why: keeps long-form reading calm.
