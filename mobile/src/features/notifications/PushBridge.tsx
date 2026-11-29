import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useAuth } from '../auth/AuthProvider';
import { canReadNotifications } from './contracts';
import { configureForegroundPresentation, ensureChannels, obtainRegistration, tappedContent, tappedNotificationId } from './push';
import { pushMessages } from './messages';

/**
 * Connects native push to the session: keeps an already-granted device registered, refreshes
 * the inbox when a push arrives and opens the notification detail when one is tapped. The
 * detail screen loads the notification for the signed-in user only, so a push from another
 * account or organization never opens its origin.
 */
export function PushBridge() {
  const { state, controller, language } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const signedIn = state.status === 'signedIn' && canReadNotifications(state.session.user);
  const userKey = state.status === 'signedIn' ? `${state.session.user.id}:${state.session.organization.id}` : '';
  const pending = useRef<{ id: string; title: string; body: string } | null>(null);

  useEffect(() => { configureForegroundPresentation(); }, []);

  useEffect(() => {
    if (!signedIn || Platform.OS === 'web') return;
    let active = true;
    void (async () => {
      await ensureChannels(pushMessages[language].channels).catch(() => {});
      const registration = await obtainRegistration(language, { ask: false }).catch(() => null);
      if (active && registration && typeof registration === 'object') await controller.registerPushDevice(registration).catch(() => {});
    })();
    return () => { active = false; };
  }, [signedIn, userKey, controller, language]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const id = tappedNotificationId(response);
      if (!id) return;
      const target = { id, ...tappedContent(response) };
      if (!signedIn) { pending.current = target; return; }
      pending.current = null;
      router.push({ pathname: '/notifications/detail', params: { ...target, archived: 'false' } });
    };
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    const received = Notifications.addNotificationReceivedListener(() => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-count'] });
    });
    if (signedIn) {
      if (pending.current) { const target = pending.current; pending.current = null; router.push({ pathname: '/notifications/detail', params: { ...target, archived: 'false' } }); }
      void Notifications.getLastNotificationResponseAsync().then(response => {
        if (response) { open(response); void Notifications.clearLastNotificationResponseAsync().catch(() => {}); }
      }).catch(() => {});
    }
    return () => { tapped.remove(); received.remove(); };
  }, [signedIn, userKey, router, queryClient]);

  return null;
}
