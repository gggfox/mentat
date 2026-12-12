# Offline review

The Review tab works with no connection. This page describes how.

## What the app does

1. While online, the app saves the review queue in `localStorage`, one copy for each user.
2. While offline, the tab shows the saved queue. Pause, Reset schedule and Delete Fact are off.
3. A grade that the user gives offline goes into a list on the device. Each entry has the Card, the grade and the time.
4. The list holds at most 500 Reviews. After that, the tab asks the user to connect.
5. When the connection returns, the app sends the list to the `reviewReplay.replay` mutation in batches of 100.

## What the server does

`reviewReplay.replay` sorts the Reviews by time and applies them in that order. Each Review gets one status.

| Status | Meaning |
| --- | --- |
| `applied` | The schedule changed and the Review is saved. |
| `duplicate` | A Review with the same Card and time exists. Nothing changes. A second send is safe. |
| `stale` | The Card has a later Review, for example from a second device. The Review is saved. The schedule does not change. |
| `skipped` | The Card is missing, belongs to another user, or is Paused, or the time is more than 5 minutes in the future. |

## Two devices

FSRS state depends on the order of Reviews. The server never applies an older Review on top of a newer one. The later Review wins. The older Review stays in the history and counts for the streak.

## Limits

- A grade that gets no answer from the server in 8 seconds goes into the same list, even when the browser is online. If the late answer arrives, the replay marks the second copy `stale`, because the app stamps the queued grade with the time of the click.
- One replay call has at most 100 Reviews.
- The device holds at most 500 Reviews.
- The tab does not save new Facts, Pause, Reset or Delete while offline.
