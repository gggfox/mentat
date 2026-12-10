---
name: verify
description: Start the Mentat app on localhost, sign in with a test account, open each tab, and take a screenshot of each. Use it to prove that a UI change works.
---

# Verify the Mentat UI

Use this skill after a change to `src/`. It gives one screenshot for each tab.

## Test account

The skill needs a test account on the Convex dev deployment. The project has no seed account.

1. Read `MENTAT_TEST_EMAIL` and `MENTAT_TEST_PASSWORD` from the environment.
2. If one is empty, stop. Report that the test account is missing. Do not use a real account.
3. Never print the password. Never write it to a file that Git tracks.

The Library tab shows only for the `admin` Role. To give the test account that Role, the owner runs `pnpm exec convex run userRoles:setRole '{"email": "<test email>", "role": "admin"}'`. Without the Role, skip the Library tab and say so.

## Steps

1. Run `pnpm install` if `node_modules` is missing.
2. Check that `.env.local` has `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL`. If not, stop and report it.
3. Start the app with `preview_start` and the name `mentat-web` (`.claude/launch.json`). It serves http://localhost:3000.
4. Open http://localhost:3000/sign-in.
5. Fill the email and password fields with the test values. Submit the form.
6. Check that the tab bar shows (`nav` with `aria-label="Main"`).
7. For each tab, click the link in the tab bar, wait for the page to load, and take a screenshot.

| Tab | Route | Note |
| --- | --- | --- |
| Trips | `/` | |
| Habits | `/habits` | |
| Review | `/review` | |
| Weight | `/weight` | |
| Library | `/library` | `admin` Role only |
| Profile | `/profile` | |

8. Read the browser console. List each error.
9. Stop the server with `preview_stop`.

## Report

Give a table with one row for each tab: the route, a pass or fail, and the screenshot. A tab fails when the page shows an error, stays blank, or logs a console error. Attach the screenshots to the pull request.

## Limits

- Use only localhost and the dev deployment from `.env.local`.
- Do not create, edit or delete data, unless the change under test needs it.
- Use a viewport of 1280 by 800. For a mobile check, use the `mobile` preset and take the same screenshots.
