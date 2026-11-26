import { BroadcastChannel as NativeBroadcastChannel } from 'node:worker_threads';
import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Notification } from './notification';
import { useNotificationReadSync } from './useNotificationReadSync';

const SCOPE = { userId: 1, workspaceId: '10' };

/**
 * Create notification test data.
 * @param overrides Fields to override.
 */
const createNotification = (overrides: Partial<Notification> = {}): Notification => ({
  id: 1,
  title: 'Test',
  isRead: false,
  ...overrides,
});

beforeEach(() => {
  // jsdom has no BroadcastChannel, so use the real one from Node.
  vi.stubGlobal('BroadcastChannel', NativeBroadcastChannel);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('notification read synchronization', () => {
  it('should sync confirmed reads without replacing notification details or rebroadcasting', async() => {
    const postMessage = vi.spyOn(NativeBroadcastChannel.prototype, 'postMessage');
    const { result: first } = renderHook(() => useNotificationReadSync(SCOPE), { wrapper: StrictMode });
    const { result: second } = renderHook(() => useNotificationReadSync(SCOPE), { wrapper: StrictMode });
    const original = [createNotification({ title: 'Current title' }), createNotification({ id: 2 })];

    act(() => {
      first.current.receiveNotifications(original);
      second.current.receiveNotifications(original);
      first.current.confirmReadNotifications([
        createNotification({ isRead: true, title: 'Older title' }),
        createNotification({ id: 2, isRead: true }),
        createNotification({ id: 3 }),
      ]);
    });

    await waitFor(() => expect(second.current.notifications).toEqual(original.map(item => ({ ...item, isRead: true }))));
    expect(first.current.notifications.map(notification => notification.id)).toEqual([1, 2]);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ notificationIds: [1, 2] });
  });

  it('should preserve confirmed reads when notifications arrive later or the server sends older state', async() => {
    const { result: first } = renderHook(() => useNotificationReadSync(SCOPE));
    const { result: second } = renderHook(() => useNotificationReadSync(SCOPE));

    act(() => {
      second.current.receiveNotifications([createNotification({ id: 2 })]);
      first.current.confirmReadNotifications([createNotification({ isRead: true }), createNotification({ id: 2, isRead: true })]);
    });
    await waitFor(() => expect(second.current.notifications[0]?.isRead).toBe(true));

    act(() => {
      second.current.receiveNotifications([createNotification(), createNotification({ id: 2, title: 'Updated title' })]);
    });
    expect(second.current.notifications).toEqual([
      createNotification({ isRead: true }),
      createNotification({ id: 2, isRead: true, title: 'Updated title' }),
    ]);
  });

  it('should ignore malformed messages', async() => {
    const view = renderHook(() => useNotificationReadSync(SCOPE));
    const channel = new NativeBroadcastChannel('app:notification-reads:v1:1:10');

    try {
      act(() => view.result.current.receiveNotifications([createNotification(), createNotification({ id: 2 })]));
      [
        null,
        { notificationIds: [] },
        { notificationIds: ['1'] },
      ].forEach(value => channel.postMessage(value));

      // A valid message sent last lets us wait for delivery of the preceding invalid messages.
      channel.postMessage({ notificationIds: [2] });

      await waitFor(() => expect(view.result.current.notifications[1]?.isRead).toBe(true));
      expect(view.result.current.notifications[0]?.isRead).toBe(false);
    } finally {
      channel.close();
    }
  });

  it('should discard old callbacks and read state when the workspace or account changes', () => {
    const view = renderHook(scope => useNotificationReadSync(scope), { initialProps: SCOPE });
    const old = view.result.current;
    const postMessage = vi.spyOn(NativeBroadcastChannel.prototype, 'postMessage');
    act(() => old.confirmReadNotifications([createNotification({ isRead: true })]));

    view.rerender({ ...SCOPE, workspaceId: '20' });
    expect(view.result.current.notifications).toEqual([]);
    act(() => old.confirmReadNotifications([createNotification({ id: 2, isRead: true })]));
    view.rerender(SCOPE);
    act(() => {
      old.receiveNotifications([createNotification({ id: 3 })]);
      view.result.current.receiveNotifications([createNotification()]);
    });
    expect(view.result.current.notifications).toEqual([createNotification()]);
    expect(postMessage).toHaveBeenCalledTimes(1);

    view.rerender({ ...SCOPE, userId: 2 });
    expect(view.result.current.notifications).toEqual([]);
    act(() => view.result.current.receiveNotifications([createNotification()]));
    expect(view.result.current.notifications[0]?.isRead).toBe(false);
  });

  it('should close the channel on unmount and ignore pending read confirmations', () => {
    const close = vi.spyOn(NativeBroadcastChannel.prototype, 'close');
    const postMessage = vi.spyOn(NativeBroadcastChannel.prototype, 'postMessage');
    const view = renderHook(() => useNotificationReadSync(SCOPE));
    const { confirmReadNotifications } = view.result.current;

    view.unmount();
    act(() => confirmReadNotifications([createNotification({ isRead: true })]));

    expect(close).toHaveBeenCalledTimes(1);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('should clear notifications and stop publishing when the user signs out', () => {
    const close = vi.spyOn(NativeBroadcastChannel.prototype, 'close');
    const postMessage = vi.spyOn(NativeBroadcastChannel.prototype, 'postMessage');
    const initialProps: { userId: number | null; } = { userId: SCOPE.userId };
    const { result, rerender } = renderHook(
      ({ userId }) => useNotificationReadSync({ userId, workspaceId: SCOPE.workspaceId }),
      { initialProps },
    );
    act(() => result.current.receiveNotifications([createNotification()]));
    const { confirmReadNotifications } = result.current;

    rerender({ userId: null });
    act(() => confirmReadNotifications([createNotification({ isRead: true })]));

    expect(result.current.notifications).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('should keep local reads working without BroadcastChannel', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const view = renderHook(() => useNotificationReadSync(SCOPE));

    act(() => {
      view.result.current.receiveNotifications([createNotification()]);
      view.result.current.confirmReadNotifications([createNotification({ isRead: true })]);
      view.result.current.receiveNotifications([createNotification()]);
    });

    expect(view.result.current.notifications).toEqual([createNotification({ isRead: true })]);
  });

  it('should preserve successful local reads when cross-tab delivery fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(NativeBroadcastChannel.prototype, 'postMessage').mockImplementation(() => {
      throw new Error('Channel unavailable');
    });
    const view = renderHook(() => useNotificationReadSync(SCOPE));

    act(() => {
      view.result.current.receiveNotifications([createNotification()]);
      view.result.current.confirmReadNotifications([createNotification({ isRead: true })]);
    });

    expect(view.result.current.notifications[0]?.isRead).toBe(true);
  });
});
