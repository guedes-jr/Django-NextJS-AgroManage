import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { InfoList, Notice, SectionLabel } from '../../components/mobile';
import type { Language } from '../../i18n/messages';
import { AgendaButton, FormField, styles as ui } from '../agenda/ui';
import { useAuth } from '../auth/AuthProvider';

const pt = {
  title: 'Documento', label: 'CPF ou CNPJ', none: 'Não informado', edit: 'Editar documento', save: 'Salvar', cancel: 'Cancelar',
  hint: 'Usado na cobrança da assinatura quando a organização não tem CPF/CNPJ.', invalid: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).',
  saved: 'Documento salvo.', failed: 'Não foi possível salvar. Tente novamente.',
};
export const profileDocumentMessages: Record<Language, typeof pt> = {
  'pt-BR': pt,
  'pt-PT': { ...pt, saved: 'Documento guardado.', failed: 'Não foi possível guardar. Tente novamente.', save: 'Guardar' },
  en: {
    title: 'Document', label: 'CPF or CNPJ', none: 'Not provided', edit: 'Edit document', save: 'Save', cancel: 'Cancel',
    hint: 'Used to bill the subscription when the organization has no CPF/CNPJ.', invalid: 'Enter a CPF (11 digits) or CNPJ (14 digits).',
    saved: 'Document saved.', failed: 'Unable to save. Try again.',
  },
  es: {
    title: 'Documento', label: 'CPF o CNPJ', none: 'No informado', edit: 'Editar documento', save: 'Guardar', cancel: 'Cancelar',
    hint: 'Se usa para cobrar la suscripción cuando la organización no tiene CPF/CNPJ.', invalid: 'Indica un CPF (11 dígitos) o CNPJ (14 dígitos).',
    saved: 'Documento guardado.', failed: 'No se pudo guardar. Inténtalo de nuevo.',
  },
};

/** CPF/CNPJ of the signed-in person (Minha conta), the billing fallback when the organization has none. */
export function ProfileDocument({ document, onSaved }: { document: string; onSaved: () => void }) {
  const { controller, language } = useAuth();
  const t = profileDocumentMessages[language];
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(document);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const save = async () => {
    const digits = value.replace(/\D/g, '');
    if (digits && digits.length !== 11 && digits.length !== 14) { setNotice({ text: t.invalid, ok: false }); return; }
    setBusy(true); setNotice(null);
    try { await controller.saveProfileDocument(digits); setEditing(false); setNotice({ text: t.saved, ok: true }); onSaved(); }
    catch { setNotice({ text: t.failed, ok: false }); }
    finally { setBusy(false); }
  };
  return <View style={{ gap: 8 }}>
    <SectionLabel title={t.title}/>
    {editing ? <>
      <FormField label={t.label} hint={t.hint}>
        <TextInput accessibilityLabel={t.label} value={value} onChangeText={setValue} keyboardType="number-pad" maxLength={18} style={ui.fieldControl} editable={!busy}/>
      </FormField>
      <AgendaButton variant="primary" label={t.save} busy={busy} disabled={busy} onPress={() => void save()}/>
      <AgendaButton label={t.cancel} disabled={busy} onPress={() => { setEditing(false); setValue(document); setNotice(null); }}/>
    </> : <>
      <InfoList rows={[[t.label, document || t.none]]}/>
      <Text style={ui.muted}>{t.hint}</Text>
      <AgendaButton label={t.edit} onPress={() => { setValue(document); setEditing(true); setNotice(null); }}/>
    </>}
    {notice && <Notice tone={notice.ok ? 'success' : 'danger'} text={notice.text}/>}
  </View>;
}
