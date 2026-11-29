import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { pushDataSchema, pushTokenSchema, type PushPermission, type PushRegistration, type PushStatus } from './pushContracts';

/** Android channels by category, created before asking for the token (names in the user's language). */
export const pushChannels = ['general', 'agenda', 'animals', 'stock', 'finance'] as const;

export function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

export function pushSupported() {
  return Platform.OS !== 'web' && Device.isDevice;
}

export async function pushPermission(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported';
  if (!projectId()) return 'unconfigured';
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

export async function ensureChannels(names: Record<(typeof pushChannels)[number], string>) {
  if (Platform.OS !== 'android') return;
  await Promise.all(pushChannels.map(id => Notifications.setNotificationChannelAsync(id, {
    name: names[id], importance: id === 'general' ? AndroidImportance.DEFAULT : AndroidImportance.HIGH,
  })));
}

/** Asks permission (only when the user chose to enable it) and returns the registration payload. */
export async function obtainRegistration(language: string, { ask }: { ask: boolean }): Promise<PushRegistration | PushStatus> {
  const status = await pushPermission();
  if (status === 'unsupported' || status === 'unconfigured') return status;
  let permission: PushPermission = status;
  if (permission !== 'granted' && ask) {
    const result = await Notifications.requestPermissionsAsync();
    permission = result.status === 'granted' ? 'granted' : result.status === 'denied' ? 'denied' : 'undetermined';
  }
  if (permission !== 'granted') return permission;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId()! });
  return {
    token: pushTokenSchema.parse(data), platform: Platform.OS === 'ios' ? 'ios' : 'android',
    app_version: Constants.expoConfig?.version ?? '', language, permission,
  };
}

export function openSystemSettings() {
  void Linking.openSettings().catch(() => {});
}

/** Foreground presentation: banner and list, badge updated by the server count. */
export function configureForegroundPresentation() {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
  });
}

/** Notification id carried by a tapped push, or ``null`` for unknown payloads. */
export function tappedNotificationId(response: Notifications.NotificationResponse | null): string | null {
  const parsed = pushDataSchema.safeParse(response?.notification.request.content.data);
  return parsed.success ? parsed.data.notification_id : null;
}

/** Title and body of the tapped push, shown when the detail cannot load without network. */
export function tappedContent(response: Notifications.NotificationResponse | null): { title: string; body: string } {
  const content = response?.notification.request.content;
  return { title: String(content?.title ?? '').slice(0, 200), body: String(content?.body ?? '').slice(0, 1000) };
}
