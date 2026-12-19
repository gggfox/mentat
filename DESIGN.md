# Design

This file records the visual design that ships in `src/styles/global.css` and `src/styles/auth.css`. Change the CSS and this file together.

## Theme

The design is blue within blue. It has two themes. `src/styles/tokens.css` holds the tokens. `:root` and `[data-theme="light"]` set the light values. `[data-theme="dark"]` sets the dark values. `src/constants/Colors.ts` has the same hex values for inline styles. `tests/themeTokens.test.ts` keeps the two in step and checks AA contrast.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#e8eefc` | `#040814` | Page |
| `--panel` | `#f6f8ff` | `#091227` | Panel and card fill |
| `--raise` | `#d3def6` | `#0f1c3d` | Hover, open row |
| `--ink` | `#050d26` | `#e6eeff` | Text |
| `--mute` | `#2e3f6b` | `#9db2e0` | Secondary text |
| `--fg` | `#123aa8` | `#86adff` | Icons, labels |
| `--edge` | `#1d3f9e` | `#4f7fe0` | Borders |
| `--hair` | `#9fb1de` | `#1d2f63` | Dividers |
| `--lead` | `#1c4ed8` | `#4b86ff` | Main action, active tab |
| `--on-lead` | `#ffffff` | `#030918` | Text on `--lead` |
| `--spice` | `#b84a05` | `#ff8a2a` | Only under the weight chart |
| `--alert` | `#a3102e` | `#ff5a73` | Only remove and errors |
| `--on-alert` | `#ffffff` | `#1a0309` | Text on `--alert` |
| `--ok` | `#0a6a3a` | `#62e3a8` | Done state |
| `--focus` | `#000000` | `#ffffff` | Focus ring |

The old `--color-*` tokens stay as aliases: `--color-background` is `--bg`, `--color-card` is `--panel`, `--color-text` is `--ink`, `--color-text-secondary` is `--mute`, `--color-accent` is `--lead`, `--color-border` is `--hair`, `--color-error` is `--alert`.

## Type

- Titles and labels: Oxanium (`--font-display`), upper case, wide letter spacing.
- Text: IBM Plex Mono (`--font-text`).
- Both fonts are self-hosted in `public/fonts/`, with their OFL license files.

## Shape and parts

- One corner shape: the top-left and bottom-right corners are cut (`--cut`, 10px). `.card` and `.ch` draw it with a 2px `--edge` line.
- Inputs and modals are square with a 2px `--edge` line.
- Every touch target is 44px or more.
- Parts in `src/components/ui/`: `Button`, `IconButton`, `Input`, `Panel`, `TitleBar`, `Checkbox` (nested diamond), `HoldToRemove`, `UndoRow`, `useUndoableRemove`.
- Hold to remove: hold 1.5 s. A keyboard or screen reader activates twice. `useUndoableRemove` hides the row, shows `UndoRow` for 6 s, then removes. It also removes when the page hides or the screen closes.

## Shell

- Below 900px a fixed bar with the tabs sits at the bottom. It adds the bottom safe area to its height.
- From 900px the bar is a 232px rail on the left with the logo.
- The active tab has `aria-current="page"`. Its plate, icon and ripple animate.
- With `prefers-reduced-motion: reduce` no animation runs, except `.spin`.

## Layout

| Breakpoint | Change |
| --- | --- |
| Below 900px | The tab bar is a bar at the bottom. |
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
