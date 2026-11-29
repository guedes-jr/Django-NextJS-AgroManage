"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";
import { ACCESS_CHANGED_EVENT } from "@/services/organizationAccess";

type Organization = { name: string; email: string | null; phone: string | null; logo: string | null };

/** Display name, contacts and logo with the same endpoint and checks as Settings › Organização. */
export function OrganizationSetup() {
  const { t } = useOrganizationLocale();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [logo, setLogo] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "saving" | "error">("loading");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    apiClient.get<Organization>("/organizations/me/").then(({ data }) => {
      if (!active) return;
      setForm({ name: data.name ?? "", email: data.email ?? "", phone: data.phone ?? "" }); setLogo(data.logo); setState("ready");
    }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [attempt]);

  const chooseLogo = (selected?: File) => {
    setMessage("");
    if (!selected) return;
    if (!selected.type.startsWith("image/")) { setMessage(t("settings.org.imageOnly")); return; }
    if (selected.size > 2 * 1024 * 1024) { setMessage(t("settings.org.imageTooLarge")); return; }
    setFile(selected); setLogo(URL.createObjectURL(selected));
  };
  const finish = async (action: "save" | "later") => {
    setState("saving"); setMessage("");
    try {
      if (action === "save") {
        if (form.name.trim().length < 2) { setMessage(t("onboardingSetup.nameRequired")); setState("ready"); return; }
        await apiClient.patch("/organizations/me/", { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() });
        if (file) {
          const data = new FormData();
          data.append("logo", file);
          try { await apiClient.patch("/organizations/me/", data, { headers: { "Content-Type": "multipart/form-data" } }); }
          catch { setMessage(t("settings.org.logoUploadFailed")); setState("ready"); return; }
        }
      }
      await apiClient.post("/organizations/me/setup/", { action });
      window.dispatchEvent(new Event(ACCESS_CHANGED_EVENT));
      router.replace("/home");
    } catch {
      // Typed values stay in the form so nothing is lost on a connection failure.
      setMessage(t("onboardingSetup.failed")); setState("ready");
    }
  };

  if (state === "loading") return <p className="p-4" role="status">{t("onboardingSetup.loading")}</p>;
  if (state === "error") return <div className="p-4" role="alert">{t("onboardingSetup.loadFailed")} <button className="btn btn-link p-0" onClick={() => { setState("loading"); setAttempt(value => value + 1); }}>{t("onboardingSetup.retry")}</button></div>;
  const busy = state === "saving";
  return <main className="container py-4" style={{ maxWidth: 720 }}>
    <span className="small text-muted">{t("onboardingSetup.step")}</span>
    <h1 className="h3 fw-bold d-flex gap-2 align-items-center"><Building2 size={22} />{t("onboardingSetup.title")}</h1>
    <p className="text-muted">{t("onboardingSetup.description")}</p>
    <div className="dashboard-card p-4 mb-3">
      <label className="d-block mb-3"><span className="small fw-semibold">{t("onboardingSetup.name")}</span><input className="form-control mt-1" value={form.name} maxLength={255} disabled={busy} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <div className="row g-3 mb-3">
        <label className="col-sm-6"><span className="small fw-semibold">{t("onboardingSetup.email")}</span><input className="form-control mt-1" type="email" value={form.email} disabled={busy} onChange={event => setForm({ ...form, email: event.target.value })} /></label>
        <label className="col-sm-6"><span className="small fw-semibold">{t("onboardingSetup.phone")}</span><input className="form-control mt-1" type="tel" value={form.phone} disabled={busy} onChange={event => setForm({ ...form, phone: event.target.value })} /></label>
      </div>
      <label className="d-block"><span className="small fw-semibold">{t("settings.org.logoTitle")}</span><input className="form-control mt-1" type="file" accept="image/*" disabled={busy} onChange={event => chooseLogo(event.target.files?.[0])} /></label>
      {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file (blob URL) */}
      {logo && <img src={logo} alt={t("settings.org.logoTitle")} className="rounded-3 mt-2" style={{ maxHeight: 72 }} />}
      <p className="small text-muted mt-3 mb-0">{t("onboardingSetup.contactsHint")}</p>
    </div>
    {message && <p className="small text-danger" role="alert">{message}</p>}
    <div className="d-flex flex-wrap gap-2">
      <button className="btn btn-success" disabled={busy} onClick={() => void finish("save")}>{t("onboardingSetup.save")}</button>
      <button className="btn btn-outline-secondary" disabled={busy} onClick={() => void finish("later")}>{t("onboardingSetup.later")}</button>
    </div>
  </main>;
}
