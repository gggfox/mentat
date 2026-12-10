# Design

This file records the visual design that ships in `src/styles/global.css` and `src/styles/auth.css`. Change the CSS and this file together.

## Theme

The app has two themes. `:root` and `[data-theme="light"]` set the light values. `[data-theme="dark"]` sets the dark values. Components read the tokens with `var(--color-*)`.

| Token | Light | Dark |
| --- | --- | --- |
| `--color-background` | `#f5f5f5` | `#121212` |
| `--color-card` | `#ffffff` | `#1e1e1e` |
| `--color-text` | `#333333` | `#e0e0e0` |
| `--color-text-secondary` | `#888888` | `#aaaaaa` |
| `--color-text-tertiary` | `#666666` | `#999999` |
| `--color-accent` | `#4169E1` | `#4169E1` |
| `--color-border` | `#eeeeee` | `#333333` |
| `--color-disabled` | `#cccccc` | `#555555` |
| `--color-shadow` | `#000000` | `#000000` |
| `--color-tab-inactive` | `#999999` | `#666666` |
| `--color-icon-on-accent` | `#ffffff` | `#ffffff` |
| `--color-error` | `#ff6b6b` | not set |

The dark theme does not set `--color-error`. It uses the light value.

## Type

- Font stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`, then the emoji fonts.
- Font smoothing is `antialiased`.

| Use | Size | Weight |
| --- | --- | --- |
| Auth title (`.auth-title`) | 28px | 700 |
| Day number (`.week-card .day-number`) | 22px | 700 |
| Input text (`.input`) | 16px | inherited |
| Auth subtitle | 15px | inherited |
| Month cell | 14px | inherited |
| Auth message, auth footer | 14px | inherited |
| Sort pill, auth label | 13px | 600 |
| Tab label, month day header, day name | 12px | 600 |
| Streak badge | 12px | 700 |
| Year month labels | 11px | inherited |
| Year day labels | 10px | inherited |

## Spacing and shape

- Spacing helpers: `.gap-4`, `.gap-6`, `.gap-8`, `.gap-10`, `.gap-12` (pixels).
- Card (`.card`): radius 14px, shadow `0 2px 4px rgba(0, 0, 0, 0.08)`.
- Input (`.input`): padding 12px 14px, radius 10px, 1px border. The border uses `--color-accent` on focus.
- Auth card: max width 400px, padding 32px, radius 16px.
- Modal: backdrop `rgba(0, 0, 0, 0.5)`. Center modal: max width 420px, radius 16px, padding 24px. Bottom modal: top radius 20px, minimum height 400px. Maximum height 80vh.
- Sort pill: padding 6px 14px, radius 20px. The active pill uses the accent color.
- Floating action button (`.fab`): 56px circle, accent color, shadow `0 4px 8px rgba(0, 0, 0, 0.25)`.
- Month cell: radius 10px, minimum height 44px. Week card: radius 14px, padding 14px.
- Year cell: 14px square, radius 3px, gap 3px.
- Color swatch: 32px circle, 6 columns, gap 8px.

## Layout

| Breakpoint | Change |
| --- | --- |
| Below 768px | The tab bar is a 64px bar at the bottom. |
| 768px and up | The tab bar is a floating 72px column on the left, radius 16px. Lists use 2 columns. |
| 1024px and up | The habit sidebar (280px) shows. Trip items use 3 columns. |
| 1200px and up | Trips use 3 columns. |
| Up to 600px | Week cards use 1 column. |

## Motion

- Color and background changes take 0.15s.
- Hover transforms take 0.12s. A year cell scales to 1.4. A week card moves up 2px.
- The `spin` keyframes turn an element 360 degrees.

## Patterns in the CSS

- Tinted backgrounds use `color-mix(in srgb, <token> 10%, transparent)`. Their borders use 27% (see `.auth-error` and `.auth-success`).
- A focus ring is a 2px `--color-accent` outline.
