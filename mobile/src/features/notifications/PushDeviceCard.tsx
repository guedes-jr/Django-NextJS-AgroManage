import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { AgendaButton, styles as s } from '../agenda/ui';
import { pushMessages } from './messages';
import { obtainRegistration, openSystemSettings, pushPermission } from './push';
import type { PushDevices, PushStatus } from './pushContracts';

/** Permission and registration of push on this device, asked only when the user taps enable. */
export function PushDeviceCard() {
  const { controller, language } = useAuth();
  const t = pushMessages[language];
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => { void pushPermission().then(setStatus).catch(() => setStatus('unsupported')); }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const [devices, setDevices] = useState<PushDevices | null>(null);
  const loadDevices = useCallback(() => { void controller.pushDevices().then(setDevices).catch(() => setDevices(null)); }, [controller]);
  useEffect(() => { loadDevices(); }, [loadDevices, status]);
  const removeDevice = async (id: string) => {
    setBusy(true); setFailed(false);
    try { await controller.removePushDeviceById(id); loadDevices(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  const enable = async () => {
    setBusy(true); setFailed(false);
    try {
      const result = await obtainRegistration(language, { ask: true });
      if (typeof result === 'object') { await controller.registerPushDevice(result); setStatus('granted'); }
      else setStatus(result);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };
  if (!status) return null;
  const text = status === 'granted' ? t.enabled : t[status];
  return <View style={[s.card, { gap: 8 }]} accessibilityState={{ busy }}>
    <Text style={s.title}>{t.title}</Text>
    <Text style={s.body} accessibilityLiveRegion="polite">{text}</Text>
    {status === 'undetermined' && <AgendaButton label={t.enable} busy={busy} disabled={busy} onPress={() => void enable()} />}
    {status === 'denied' && <AgendaButton label={t.openSettings} onPress={openSystemSettings} />}
    {!!devices && (devices.devices.length + devices.browsers.length > 0) && <View style={{ gap: 6 }}>
      <Text style={s.label}>{t.devices}</Text>
      {[...devices.devices.map(item => ({ id: item.id, label: `${item.platform === 'ios' ? 'iPhone' : 'Android'}${item.app_version ? ` · ${item.app_version}` : ''}` })),
        ...devices.browsers.map(item => ({ id: item.id, label: item.user_agent || t.browser }))].map(row =>
        <View key={row.id} style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={[s.body, { flex: 1 }]}>{row.label}</Text>
          <AgendaButton label={t.remove} disabled={busy} onPress={() => void removeDevice(row.id)} />
        </View>)}
    </View>}
    {failed && <Text style={s.error} accessibilityRole="alert">{t.failed}</Text>}
  </View>;
}
