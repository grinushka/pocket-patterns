import { z } from 'zod';

import { type Notification } from './notification';

/** User and workspace identifying a notification session. */
export type NotificationReadScope = Readonly<{

  /** Signed-in user ID, or null while signed out. */
  userId: number | null;

  /** Workspace whose notifications are displayed. */
  workspaceId: string;
}>;

/** Cross-tab channel for confirmed notification reads. */
export type NotificationReadChannel = Readonly<{

  /** Send confirmed read IDs to other tabs of the same user and workspace. */
  publishReadIds: (notificationIds: readonly Notification['id'][]) => void;

  /** Stop listening and release the channel. */
  close: () => void;
}>;

const readMessageSchema = z.object({
  notificationIds: z.array(z.number().int().positive()).min(1),
});

/**
 * Open a channel shared by the tabs of one user and workspace, or return null when the browser does not support it.
 * @param userId Signed-in user ID.
 * @param workspaceId Workspace whose notifications are displayed.
 * @param onNotificationsRead Callback for read notification IDs received from another tab.
 */
export const createNotificationReadChannel = (
  userId: number,
  workspaceId: string,
  onNotificationsRead: (notificationIds: readonly Notification['id'][]) => void,
): NotificationReadChannel | null => {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }

  // The name carries the scope, so tabs of another user or workspace never hear these messages.
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(`app:notification-reads:v1:${userId}:${workspaceId}`);
  } catch (error: unknown) {
    console.error('Failed to open notification read channel:', error);
    return null;
  }

  channel.addEventListener('message', (event: MessageEvent<unknown>) => {
    const result = readMessageSchema.safeParse(event.data);
    if (result.success) {
      onNotificationsRead(result.data.notificationIds);
    }
  });

  return {
    publishReadIds(notificationIds) {
      if (notificationIds.length === 0) {
        return;
      }

      // Local state is already updated, so a failed broadcast must not throw.
      try {
        channel.postMessage({ notificationIds: [...notificationIds] } satisfies z.infer<typeof readMessageSchema>);
      } catch (error: unknown) {
        console.error('Failed to broadcast notification reads:', error);
      }
    },
    close() {
      channel.close();
    },
  };
};
