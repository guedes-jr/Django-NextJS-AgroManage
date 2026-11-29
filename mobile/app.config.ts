import type { ConfigContext, ExpoConfig } from 'expo/config';
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim();
  // Push needs an EAS project: the Expo token is generated for this projectId.
  const projectId = process.env.EAS_PROJECT_ID?.trim();
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim();
  return { ...config, name: config.name ?? 'Fazenda Mais', slug: config.slug ?? 'fazenda-mais-mobile',
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
    extra: { ...config.extra, ...(projectId ? { eas: { ...(config.extra?.eas ?? {}), projectId } } : {}) },
    plugins: [
      ...(config.plugins ?? []),
      ['expo-notifications', { color: '#24663D' }] as [string, { color: string }],
      // QR labels (plan section 13): camera only for reading codes; no microphone, no recording.
      ['expo-camera', { cameraPermission: 'O Fazenda+ usa a câmera para ler as etiquetas QR de tanques, equipamentos e lotes.', microphonePermission: false, recordAudioAndroid: false }] as [string, Record<string, unknown>],
      ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }] as [string, { iosUrlScheme: string }]] : []),
    ] };
};
