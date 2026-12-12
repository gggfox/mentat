# Save a link from the iPhone share sheet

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
