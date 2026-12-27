# Save a link from the iPhone share sheet and from the Mac

There are three ways to save a link in one step:

| Way | Where | Result |
| --- | --- | --- |
| "Save to Mentat" Shortcut | iPhone share sheet | A Document in the Library |
| ["Bookmark in Mentat" Shortcut](#bookmark-in-mentat-iphone) | iPhone share sheet | A Bookmark |
| ["Save to Mentat" button](#save-to-mentat-button-mac) | Bookmark bar of Chrome, Zen or Safari | A Bookmark, after you click Save |

## Save to the Library (iPhone)

Safari on iOS does not support the PWA `share_target`. An Apple Shortcut sends the link to Mentat instead.

```mermaid
flowchart LR
  A[Share sheet] --> B[Apple Shortcut]
  B -->|POST /share, Bearer token| C[Convex HTTP action]
  C --> D{Token known and admin?}
  D -- no --> X[401 or 403]
  D -- yes --> E{Under the limit?}
  E -- no --> Y[429]
  E -- yes --> F[Save the Document]
```

## Endpoint

`POST https://<deployment>.convex.site/share`

| Item | Value |
| --- | --- |
| Header `Authorization` | `Bearer <personal access token>` |
| Header `Content-Type` | `application/json` |
| Body | `{"url": "https://example.com/page", "note": "optional"}` |
| Reply 200 | `{"message", "documentId", "duplicate"}`. `duplicate` is `true` when the link was already in the Library |

| Status | Cause |
| --- | --- |
| 400 | The body is not JSON, has no `url`, or the link is not an http or https link |
| 401 | The token is missing, wrong, or revoked |
| 403 | The user of the token is not an admin |
| 413 | The body is larger than 8,192 bytes |
| 422 | The platform blocks the app. Send a `note` that holds the text |
| 429 | More than 30 new Documents in one hour. Wait, then try again |

## Limits

| Limit | Value |
| --- | --- |
| Body | 8,192 bytes |
| `url` | 2,048 characters |
| `note` | 2,000 characters |
| New Documents for each user | 30 in one hour, from all sources |

## Token

The endpoint uses the same personal access tokens as the MCP server. Convex stores only a hash of each token. A revoked token stops working at once.

A token gives the same access as the `/mcp` endpoint. Make a separate token for the iPhone. Name it "iPhone Shortcut". Revoke it if you lose the phone.

## Set up the Shortcut (owner steps)

1. Open the Mentat app on a computer. Go to the Profile tab.
2. Make a new access token. Name it "iPhone Shortcut". Copy the token. The app shows it one time.
3. Send the token to the iPhone with a password manager. Do not send it in a chat.
4. On the iPhone, open the Shortcuts app. Tap the plus button to make a new Shortcut. Name it "Save to Mentat".
5. Tap the info button. Turn on "Show in Share Sheet". Set "Share Sheet Types" to URLs only (also Safari web pages).
6. Add the action "Get Contents of URL". Set the URL to `https://<deployment>.convex.site/share`. Use your Convex site URL (`VITE_CONVEX_SITE_URL`).
7. Open "Show More" on the action. Set Method to `POST`.
8. Add the header `Authorization` with the value `Bearer ` followed by the token.
9. Add the header `Content-Type` with the value `application/json`.
10. Set Request Body to `JSON`. Add a Text field `url`. Set its value to the variable "Shortcut Input".
11. Optional: add a second action "Ask for Input" before it, and send the answer as the field `note`.
12. Add the action "Show Notification". Show the result of the request.
13. Test it. In Safari, open a page. Tap Share, then "Save to Mentat". Open the Library tab and look for the page.

If the Shortcut shows "unauthorized", make a new token and change the header. If it shows "too many saves", wait one hour.

## Bookmark in Mentat (iPhone)

This Shortcut adds a Bookmark. It does not read the page into the Library.

```mermaid
flowchart LR
  A[Share sheet] --> B[Apple Shortcut]
  B -->|POST /bookmark, Bearer token| C[Convex HTTP action]
  C --> D{Token known and admin?}
  D -- no --> X[401 or 403]
  D -- yes --> E{Under the limit?}
  E -- no --> Y[429]
  E -- yes --> F[Add the Bookmark]
  F --> G[History: the Access token]
```

`POST https://<deployment>.convex.site/bookmark`

| Item | Value |
| --- | --- |
| Header `Authorization` | `Bearer <access token>` |
| Header `Content-Type` | `application/json` |
| Body | `{"url": "https://example.com/page", "title": "optional"}` |
| Reply 200 | `{"message", "status", "bookmarkId"}`. `status` is `added`, `duplicate` or `restored` |

| Status | Cause |
| --- | --- |
| 400 | The body is not JSON, has no `url`, or the link is not an http or https link of at most 2,048 characters |
| 401 | The token is missing, wrong, or revoked |
| 403 | The user of the token is not an admin |
| 409 | The list has 10,000 Bookmarks, with the Archive |
| 413 | The body is larger than 8,192 bytes |
| 429 | The token added 60 new Bookmarks in one hour. Wait, then try again |

The limit counts each new Bookmark that the Access token added, also through `/mcp`. Thus, use a separate token for the iPhone. The route also answers 429 when the Bookmark history has 2,000 or more entries in the last hour. A title of more than 500 characters is cut.

### Set up the Shortcut (owner steps)

You can use the token "iPhone Shortcut" of the first Shortcut. The history then shows "Access token: iPhone Shortcut".

1. On the iPhone, open the Shortcuts app.
2. Touch and hold "Save to Mentat". Tap Duplicate.
3. Open the copy. Change its name to "Bookmark in Mentat".
4. Open the action "Get Contents of URL". Change the end of the URL from `/share` to `/bookmark`.
5. In the JSON body, keep the field `url` with the variable "Shortcut Input".
6. If the copy has the action "Ask for Input", delete the action and the field `note`.
7. Optional: add the text field `title`. Set its value to the variable "Shortcut Input". Tap the variable, then select "Name".
8. Keep the headers `Authorization` and `Content-Type`, and the action "Show Notification".
9. Check that "Show in Share Sheet" is on.
10. Test it. In Safari, open a page. Tap Share, then "Bookmark in Mentat". The notification shows "Bookmark added".

Without the field `title`, the title is the link. You can change it on the Bookmarks screen.

## Save to Mentat button (Mac)

```mermaid
flowchart LR
  B[Save to Mentat button] -->|link and title after the # sign| W[Add page in a small window]
  W --> S{Signed in?}
  S -- no --> L[Sign in]
  L --> W
  S -- yes --> K{Click on Save?}
  K -- yes --> M[Bookmark]
  K -- no --> N[Nothing is saved]
```

The link and the title are in the fragment of the address. The browser does not send a fragment to the server. The add page removes it from the address at once and keeps it in the storage of that window.

### Set up the button (owner steps)

Do these steps one time in each browser.

1. Show the bookmark bar. In Chrome and Safari, press Command+Shift+B. In Zen, open the View menu, then Toolbars, and show the bookmarks toolbar.
2. Open the Mentat app in this browser. Go to the Bookmarks screen.
3. Click "Bar button".
4. Drag the button "Save to Mentat" to the bookmark bar.
5. Open a web page. Click "Save to Mentat" in the bookmark bar.
6. If the browser blocks the window, permit pop-ups for that site.
7. Check the link, the title, the folder and the Tags. Click Save.

If you cannot drag the button, click "Copy the code". Make a new bookmark in the browser. Put the code in its address field.

Some sites block the button. For such a page, copy its link and use Add on the Bookmarks screen.

The button opens the Mentat address where you made it. A button from staging adds the Bookmark to staging.
