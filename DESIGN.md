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
- The shared parts are in `src/components/ui/`. See "Components" below.
- `ExpandButton` opens an `Expander` below it. Use it for secondary forms (Add a Fact, Import or export, the Tag filter, Log weight). The content stays mounted, so typed text stays.
- Glyphs (`Glyph` in `src/components/shell/icons.tsx`) are angular, 2px stroke, square caps. Trips use them for state: an outline diamond is planned, a filled diamond with a check is done.
- Icons come from one angular set. Do not add an icon library.
  - Tab icons and Glyphs: `src/components/shell/icons.tsx` (28px grid).
  - Icons in screens: `src/components/ui/icons.tsx` (24px grid). Each icon is one path with a 2px stroke, miter joins and `non-scaling-stroke`, so the line is 2px at every size.
  - Draw with straight lines, diamonds, octagons and cut corners. Do not use circles, arcs or round ends.
  - An icon without `aria-label` is hidden from screen readers. An icon that is the only content of a control gets its name from the control (`IconButton` `label`).
- Hold to remove: hold 1.5 s. A keyboard or screen reader activates twice. `useUndoableRemove` hides the row, shows `UndoRow` for 6 s, then removes. It also removes when the page hides or the screen closes.
- `UndoRow` has the cut-corner shape with a 2px `--lead` line. A 3px bar at the bottom shrinks for the 6 s. From 900px, in the trip grid, it has the height of a trip card (`--trip-card-height`, 112px).
- Loading: a `SkeletonGroup` sets `aria-busy`. It stays hidden for 250 ms (`SKELETON_DELAY_MS`), so a fast load shows no skeleton. Then it fades in (240ms) and puts a status message for screen readers. `Skeleton` bars are static, with no shimmer, in `--skeleton-tone` (`--fg` 9% on `--panel`). In forced colors the bars use `GrayText`.
- Scroll bars are thin. The thumb is `--scrollbar-thumb` and the track is transparent. The main vertical scroll bar sits at the right edge of the window, because each `.scroll-area` fills the content column and `.page-width` centers the content with padding (`--page-max`).
- Rich editor (Milkdown Crepe): the frame is a 2px `--edge` line that changes to `--lead` on focus. The block handle sits inside the frame, in a 60px left gutter. Touch screens hide the block handle. The toolbar and the slash menu are square, with a 2px `--edge` line and no shadow.
- Diagram editor (Excalidraw): `.diagram-dialog .excalidraw` maps the Excalidraw CSS variables to the theme tokens: square corners, 2px `--edge` lines, no shadows, `--lead` for the selected tool. In dark mode Excalidraw inverts the canvas on screen only; the saved SVG is always light. Only Clear canvas and Help stay in its menu. The Excalidraw library button is hidden. The dialog renders in a portal on `body`, so the tab bar cannot cover it. New elements use the Mentat look: `--edge` light stroke (`#1d3f9e`), 1px stroke, no roughness (architect), sharp corners, sharp arrows, and the Nunito font (`MENTAT_ITEM_DEFAULTS` in `DiagramDialog.tsx`). Below 730px the toolbar tools are 30px by 44px and the other buttons are 44px.

## Components

All shared parts are in `src/components/ui/`. Import them from `@/components/ui`. `src/components/ui/ui.css` holds their styles. A screen folder (`trip/`, `habit-tracker/`, `library/`, `study/`, `review/`, `weight/`) holds only the parts of that screen. Do not make a second version of a shared part in a screen folder. Change the shared part.

| Part | Use |
| --- | --- |
| `Page` | The frame of each screen: `.screen`, the scroll area, the `TitleBar` and the content column. Props: `title`, `meta` (right side of the title row), `leading` (for example a back button), `width` (`narrow` or `wide`), `overlay` (fixed bars and modals). |
| `TitleBar` | The page title: a `--lead` plate with a cut corner. Only `Page` uses it. |
| `SectionHeading` | An `h2` or `h3` heading in a panel or a section: Oxanium, 14px, upper case, `--fg`. |
| `Panel` | A cut-corner card with a 2px `--edge` line. |
| `icons` (`Plus`, `Trash2`, …) | The angular icon set. `IconComponent` is the type for an `icon` prop. |
| `Button`, `IconButton` | Text button (`primary`, `secondary`, `outline`, `ghost`, `link`, `danger`) and icon-only button with an accessible `label`. |
| `Input`, `TextArea` | Square text boxes with a 2px `--edge` line. `leading` puts an icon in front of the text. |
| `InputGroup` | A text box and its button in one row. They share one border and one focus ring around the group. The button fills the full height and has only the bottom-right cut. Use it for every "type, then press" action (Save a link, Search, Create a token, Add a Tag, Copy the token). Do not put a button inside a text box. |
| `EmptyState` | Icon, title, text and an optional action for an empty list. `framed` puts it in a panel. |
| `DialogProvider`, `useDialog` | In-app dialogs. `useDialog().confirm({ title, message, confirmLabel, danger })` returns a `Promise<boolean>`. `notice({ title, message })` shows an error or a message. They use the native `<dialog>` with `showModal()`: focus stays in the dialog, Escape cancels, and the first button gets focus. Do not use `window.alert`, `confirm` or `prompt`. `tests/sharedParts.test.ts` fails on them. |
| `ExpandButton`, `Expander` | A button that opens a secondary form below it. |
| `Checkbox`, `HoldToRemove`, `UndoRow`, `useUndoableRemove` | Done state and safe remove with undo. |
| `Skeleton`, `SkeletonGroup`, `SkeletonLines` | Loading placeholders. |

Modals (`BottomSheetModal`) and dialogs are square or cut-corner with a 2px `--edge` line. Their title uses `.ui-dialog-title`. Their buttons sit in `.ui-dialog-actions`, at the right.

## Page frame

- Every screen uses `Page`. `tests/sharedParts.test.ts` fails on a screen that builds its own `.screen` or uses `page-width`.
- The frame is left aligned in the content column. The title has the same x-position on every tab: 16px from the left edge on a phone, 24px from the rail from 900px.
- Padding: 16px on a phone, 24px from 900px. The top padding is the same as the side padding. The bottom padding is 48px.
- Width: `narrow` is 760px of content (Review, Weight, Trip). `wide` is 1200px (Trips, Habits, Library, Study, Profile).
- The page is a flex column with a 16px gap. The title row, toolbars, panels and sections use this gap, not their own margins.

## Study

- The Study tab is for an admin only, the same as the Library. It shows data that Claude saves through MCP. It starts no session.
- The open session is first, in a `Panel`: the book, the goal, the scores and the current Figure. It changes live.
- Each book is a row with its last session, the count of weak Sections and the next step. Below 1100px, a tap opens the book below its row.
- A score is a number from 0 to 4. A dash means no score. The marks "Now" and "Weak" are text in a 1px line, so color is not the only sign.
- The score table changes to one block for each Section when its container is narrower than 460px (`ScoreTable`). It does not scroll sideways.
- A Figure has a white background in the two themes, because book pictures are made for white paper.
- A learning record has an Edit and a Delete button. Edit opens a form in place of the row. Delete asks first with `useDialog`.

## Shell

- Below 900px a fixed bar with the tabs sits at the bottom. It adds the bottom safe area to its height.
- From 900px the bar is a 232px rail on the left with the logo.
- The active tab has `aria-current="page"`. It follows the router location, so the plate moves on the tap, before the new screen loads. One plate slides to the active tab. It is a copy of the tab list in `--lead`, cut with `clip-path` (`.tab-list-active`), so a fast second tap interrupts it.
- A tab change uses a view transition on `.tabs-content`. The new screen moves in from the side of the new tab (from above or below on the rail).
- Below 900px a horizontal swipe on a screen moves to the next or previous tab. The screen follows the finger. It changes tab at 30% of the width or on a fast flick, and returns otherwise. Inputs, dialogs and areas that scroll sideways do not start a swipe.
- A pressed tab gets a `--lead` tint (28%) at once and its icon scales to 0.88. With a mouse, a hovered tab is `--raise`.
- The router preloads a route on hover or touch (`defaultPreload: "intent"`). The tab routes also preload when the browser is idle (`usePreloadTabs`).
- With `prefers-reduced-motion: reduce` no animation runs, except `.spin`.

## Bookmarks screen

- Three views: List, Archive and History. Buttons with `aria-pressed` change the view.
- From 900px the folders are a list at the left. Below 900px they are a select next to the Tag select.
- A row has a checkbox, the link, and two buttons: Save to Library and Edit. Edit opens a form below the row, with hold to delete.
- A selection shows a panel with a `--lead` line, with Move and hold to delete. A delete shows `UndoRow` first.
- "Bar button" opens a panel with the Save to Mentat button to drag, and a Copy control. Up to 480px it has its own row below Add and Import.
- The add page (`/bookmarks/add`) is a window of 480 by 720 with no tab bar. It has the same form as Add. After Save, the result replaces the form.
- An actor label has an `--edge` line for "You" and a `--lead` fill for an agent.

## Layout

| Breakpoint | Change |
| --- | --- |
| Below 900px | The tab bar is a bar at the bottom. |
| 900px and up | Trips use 2 columns. The page padding is 24px. |
| 1024px and up | The habit sidebar (280px) shows. |
| 1200px and up | Trips use 3 columns. |
| Up to 600px | Week cards use 1 column. |
| 900px and up | Profile uses 2 stacks (5fr and 6fr). |
| 1100px and up | Study shows the books on the left and one book on the right. The Figure of the open session is beside its scores. |
| 1100px and up | Library uses 2 equal columns. The right column is sticky and shows the detail, the empty state, Tags and Usage. |

## Motion

- Color and background changes take 0.15s.
- Hover transforms take 0.12s. A year cell scales to 1.4. A week card moves up 2px.
- The `spin` keyframes turn an element 360 degrees.
- Easing tokens: `--ease-out` for things that enter or answer a tap, `--ease-in-out` for things that move on screen (the tab plate), `--ease-drawer` for the swipe.
- Tab plate: 260ms. Tab view transition: 220ms, swipe: 280ms. An `Expander` opens in 260ms and closes in 200ms (`grid-template-rows` from `0fr` to `1fr`).
- Checkbox: on check the middle diamond grows from 0.4, then the core diamond scales in with a small overshoot (360ms), and a ring fades out. The trip item text then turns `--mute` and gets a line through it (200ms, 120ms delay).
- Habits: the period row (‹ title ›) is in the same place for year, month and week. The month grid always has 6 rows, so nothing moves when the period changes.

## Patterns in the CSS

- Tinted backgrounds use `color-mix(in srgb, <token> 10%, transparent)`. Their borders use 27% (see `.auth-error` and `.auth-success`).
- A text box shows focus with a 3px `--focus` outline inside its border. An `InputGroup` shows one 2px `--focus` outline 2px outside the group.
