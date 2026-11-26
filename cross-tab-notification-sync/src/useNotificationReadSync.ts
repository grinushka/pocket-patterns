import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { type Notification } from './notification';
import { createNotificationReadChannel, type NotificationReadChannel, type NotificationReadScope } from './notificationReadChannel';
import {
  markNotificationsRead,
  confirmNotificationReads,
  createNotificationState,
  mergeIncomingNotifications,
  type NotificationState,
} from './notificationState';

type Session = Readonly<{

  /** Scope the session was opened for. */
  scope: NotificationReadScope;

  /** Cross-tab delivery, or null when the browser does not support it. */
  channel: NotificationReadChannel | null;
}>;

type ScopedState = Readonly<{

  /** Scope these notifications belong to. */
  scope: NotificationReadScope;

  /** Loaded notifications and confirmed reads. */
  state: NotificationState;
}>;

// Shared so that renders before the first update return the same notifications array.
const EMPTY_STATE = createNotificationState();

/**
 * Get the state of the given scope, or an empty state if the stored one belongs to an older scope.
 * @param scopedState Stored state.
 * @param scope Current scope.
 */
const getStateForScope = (scopedState: ScopedState, scope: NotificationReadScope): NotificationState =>
  (scopedState.scope === scope ? scopedState.state : EMPTY_STATE);

/**
 * Keep notifications and confirmed read statuses scoped to the current user and workspace, and in sync across tabs.
 * @param scope Signed-in user and workspace.
 */
export const useNotificationReadSync = ({ userId, workspaceId }: NotificationReadScope) => {
  const scope = useMemo(() => ({ userId, workspaceId }), [userId, workspaceId]);

  // Open while signed in. Callbacks from an older scope see a different session and do nothing.
  const sessionRef = useRef<Session | null>(null);
  const [scopedState, setScopedState] = useState<ScopedState>(() => ({ scope, state: EMPTY_STATE }));

  const getCurrentSession = useCallback(() => (sessionRef.current?.scope === scope ? sessionRef.current : null), [scope]);

  const updateState = useCallback((update: (state: NotificationState) => NotificationState) => {
    setScopedState(previous => ({ scope, state: update(getStateForScope(previous, scope)) }));
  }, [scope]);

  useEffect(() => {
    if (scope.userId === null) {
      return;
    }

    const channel = createNotificationReadChannel(
      scope.userId,
      scope.workspaceId,
      ids => {
        updateState(state => markNotificationsRead(state, ids));
      },
    );
    sessionRef.current = { scope, channel };

    return () => {
      sessionRef.current = null;
      channel?.close();
    };
  }, [scope, updateState]);

  const receiveNotifications = useCallback((incoming: readonly Notification[]) => {
    if (getCurrentSession() === null) {
      return;
    }
    updateState(state => mergeIncomingNotifications(state, incoming));
  }, [getCurrentSession, updateState]);

  const confirmReadNotifications = useCallback((savedNotifications: readonly Notification[]) => {
    const session = getCurrentSession();
    if (session === null) {
      return;
    }
    updateState(state => confirmNotificationReads(state, savedNotifications));

    // BroadcastChannel never delivers a message back to its sender, so this tab updates itself above.
    session.channel?.publishReadIds(savedNotifications.filter(notification => notification.isRead).map(notification => notification.id));
  }, [getCurrentSession, updateState]);

  const { notifications } = getStateForScope(scopedState, scope);

  return useMemo(() => ({
    notifications,
    receiveNotifications,
    confirmReadNotifications,
  }), [notifications, receiveNotifications, confirmReadNotifications]);
};
