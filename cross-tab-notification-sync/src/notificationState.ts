import { type Notification } from './notification';

/** Loaded notifications and confirmed read history. */
export type NotificationState = Readonly<{

  /** Notifications received from the server. */
  notifications: readonly Notification[];

  /** Confirmed reads, including notifications not yet loaded. */
  readIds: ReadonlySet<Notification['id']>;
}>;

/** Create an empty notification state. */
export const createNotificationState = (): NotificationState => ({ notifications: [], readIds: new Set() });

/**
 * Apply confirmed reads without adding notifications or replacing their details.
 * @param state Current notification state.
 * @param ids Confirmed notification IDs.
 */
export const markNotificationsRead = (state: NotificationState, ids: readonly Notification['id'][]): NotificationState => {
  const readIds = new Set([...state.readIds, ...ids]);
  return {
    readIds,
    notifications: state.notifications.map(notification =>
      readIds.has(notification.id) && !notification.isRead ? { ...notification, isRead: true } : notification),
  };
};

/**
 * Merge incoming notifications while preserving previously confirmed reads.
 * Incoming entries replace existing ones with the same ID and come first.
 * @param state Current notification state.
 * @param incoming Notifications received from the server.
 */
export const mergeIncomingNotifications = (state: NotificationState, incoming: readonly Notification[]): NotificationState => {
  const incomingIds = new Set(incoming.map(notification => notification.id));
  const kept = state.notifications.filter(notification => !incomingIds.has(notification.id));
  return markNotificationsRead(
    { ...state, notifications: [...incoming, ...kept] },
    incoming.filter(notification => notification.isRead).map(notification => notification.id),
  );
};

/**
 * Update loaded notifications from a save response without adding unloaded entries.
 * @param state Current notification state.
 * @param savedNotifications Notifications returned by the server.
 */
export const confirmNotificationReads = (state: NotificationState, savedNotifications: readonly Notification[]): NotificationState =>
  markNotificationsRead(
    {
      ...state,
      notifications: state.notifications.map(notification =>
        savedNotifications.find(saved => saved.id === notification.id) ?? notification),
    },
    savedNotifications.filter(notification => notification.isRead).map(notification => notification.id),
  );
