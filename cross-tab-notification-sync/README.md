# Cross-tab notification sync

A user has the app open in three tabs and marks a notification as read in one of them. Without syncing, the other two tabs keep showing it as unread until they reload.

This pattern uses [`BroadcastChannel`](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel) to tell the other tabs about confirmed reads. Notifications themselves still come from the server; the channel only carries read IDs between tabs of the same browser.

The article [Mark as Read, Everywhere](https://violetsoloveva.substack.com/p/mark-as-read-everywhere) walks through the choices behind it (also on [dev.to](https://dev.to/grinushka/mark-as-read-everywhere-2pd)).

## Files

| File | Role |
| --- | --- |
| [`notificationReadChannel.ts`](./src/notificationReadChannel.ts) | Opens the channel, validates incoming messages and publishes read IDs. |
| [`notificationState.ts`](./src/notificationState.ts) | Pure functions that merge server data and confirmed reads. |
| [`useNotificationReadSync.ts`](./src/useNotificationReadSync.ts) | React hook that connects the two and handles user or workspace switches. |
| [`useNotificationReadSync.test.tsx`](./src/useNotificationReadSync.test.tsx) | Tests with Node's real `BroadcastChannel`. |

## Usage

```tsx
const { notifications, receiveNotifications, confirmReadNotifications } = useNotificationReadSync({ userId, workspaceId });

// When the server pushes notifications (SSE, WebSocket, polling):
receiveNotifications(incoming);

// After the server confirms a "mark as read" request:
const saved = await api.markAsRead(ids);
confirmReadNotifications(saved);
```

## Design choices

- **The scope is in the channel name** (`app:notification-reads:v1:<userId>:<workspaceId>`). Tabs of another user or workspace listen on a different channel and never receive these messages, so the payload is just `{ notificationIds }`.
- **Only server-confirmed reads are published.** A click that fails to save never reaches other tabs.
- **The sender updates itself.** `BroadcastChannel` doesn't deliver a message back to the tab that sent it, so the hook updates local state first and then publishes.
- **Reads are remembered before their notifications arrive.** A tab can hear about a read before the server has sent it that notification. `readIds` keeps the read, and later server data can't flip it back to unread.
- **Stale work is ignored.** A save that finishes after the user switched workspace or signed out belongs to an old session, so it doesn't update state or publish.
- **Messages are validated** with Zod, even though only the same origin can post to the channel.
- **It degrades gracefully.** Without `BroadcastChannel`, reads still work in the current tab. A failed broadcast is logged and doesn't undo the local update.
- **The channel is closed** on unmount, sign-out and scope change.

## Limits

- Closed tabs miss messages. They get the current state from the server when they open.
- Only the same browser profile is covered. Other devices need the server to push read status.
