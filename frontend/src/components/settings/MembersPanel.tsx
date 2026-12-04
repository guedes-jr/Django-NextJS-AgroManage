"use client";

import "@/app/home/settings/settings.css";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Ellipsis, Filter as FilterIcon, Headphones, History, Plus, Search, ShieldCheck, UserRound, UserRoundMinus, UserRoundPlus, Users } from "lucide-react";

import OperatorScopeOptions, { VETERINARY_SEGMENT, emptyOperatorScope, scopedRoles } from "@/components/auth/OperatorScopeOptions";
import UserContacts, { initialContacts, type UserContact } from "@/components/auth/UserContacts";
import WhatsAppContactOptions from "@/components/auth/WhatsAppContactOptions";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { type TranslationKey, useOrganizationLocale } from "@/lib/locale";
import { apiClient } from "@/services/api";
import { type Member, type UserRole, canManageMembers, getMemberActivity, type MemberActivity, memberError, roleLabels } from "@/services/memberService";

import { getInitials } from "@/lib/formatters";

const PAGE_SIZE = 8;
const roles = Object.keys(roleLabels) as UserRole[];
const roleLabelKey: Record<UserRole, TranslationKey> = {
  admin: "role.admin", manager: "role.manager", operator: "role.operator", veterinarian: "users.role.veterinarian",
};
const roleDescKey: Record<UserRole, TranslationKey> = {
  admin: "members.roleDesc.admin", manager: "members.roleDesc.manager", operator: "members.roleDesc.operator", veterinarian: "members.roleDesc.veterinarian",
};
type Filter = "active" | "inactive" | "all";
type FormState = {
  email: string; full_name: string; phone: string; phone_is_whatsapp: boolean; phone_is_telegram: boolean; contacts: UserContact[] | null; receive_system_alerts: boolean;
  role: UserRole; segments: string[]; operator_read_only: boolean; password: string; password_confirm: string;
};
const emptyForm: FormState = {
  email: "", full_name: "", phone: "", phone_is_whatsapp: false, phone_is_telegram: false, contacts: null, receive_system_alerts: false, role: "operator",
  ...emptyOperatorScope, password: "", password_confirm: "",
};

export function MembersPanel({ embedded = false }: { embedded?: boolean }) {
  const { t, language } = useOrganizationLocale();
  const { showToast } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [me, setMe] = useState<{ id: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Filter>("active");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Member | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [email, setEmail] = useState("");
  const [activity, setActivity] = useState<MemberActivity[] | null>(null);
  const [activityFailed, setActivityFailed] = useState(false);
  const [moreActivity, setMoreActivity] = useState(false);
  const [activityRevision, setActivityRevision] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([apiClient.get<Member[]>("/auth/members/"), apiClient.get<{ id: string; role: string }>("/auth/me/")])
      .then(([list, current]) => { if (active) { setMembers(list.data); setMe(current.data); setLoadError(""); } })
      .catch(() => { if (active) setLoadError(t("members.loadError")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt, t]);

  const canManage = canManageMembers(me?.role);
  useEffect(() => {
    if (!canManage) return;
    const controller = new AbortController();
    getMemberActivity(moreActivity ? 20 : 3, controller.signal).then(rows => {
      if (!controller.signal.aborted) { setActivity(rows); setActivityFailed(false); }
    }).catch(() => { if (!controller.signal.aborted) setActivityFailed(true); });
    return () => controller.abort();
  }, [canManage, moreActivity, activityRevision]);
  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return members
      .filter(member => filter === "all" || member.is_active === (filter === "active"))
      .filter(member => !query || member.full_name.toLocaleLowerCase().includes(query) || member.email.toLocaleLowerCase().includes(query));
  }, [filter, members, search]);
  const counts = useMemo(() => ({ active: members.filter(m => m.is_active).length, inactive: members.filter(m => !m.is_active).length, all: members.length }), [members]);

  const lastPage = Math.max(0, Math.ceil(visible.length / PAGE_SIZE) - 1);
  const activePage = Math.min(page, lastPage);
  const currentRows = visible.slice(activePage * PAGE_SIZE, (activePage + 1) * PAGE_SIZE);
  const adminCount = members.filter(member => member.role === "admin" && member.is_active).length;
  const openCreate = (address = "") => { setEditing(null); setForm({ ...emptyForm, email: address.trim() }); setFormError(""); setFormOpen(true); };
  const openEdit = (member: Member) => {
    setEditing(member);
    setForm({
      ...emptyForm, email: member.email, full_name: member.full_name, phone: member.phone || "", phone_is_whatsapp: member.phone_is_whatsapp ?? false, phone_is_telegram: member.phone_is_telegram ?? false, contacts: member.contacts ?? null,
      receive_system_alerts: member.receive_system_alerts ?? true, role: member.role, segments: member.segments || [], operator_read_only: member.operator_read_only,
    });
    setFormError(""); setFormOpen(true);
  };
  const roleLocked = !!editing && (editing.organization_responsible || editing.id === me?.id);
  const setRole = (role: UserRole) => setForm(current => ({ ...current, role, ...(scopedRoles.includes(role) ? {} : emptyOperatorScope) }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing && form.password !== form.password_confirm) { setFormError(t("members.form.passwordMismatch")); return; }
    setSaving(true); setFormError("");
    const scope = scopedRoles.includes(form.role)
      ? { segments: form.role === "veterinarian" ? form.segments.filter(code => code !== VETERINARY_SEGMENT) : form.segments, operator_read_only: form.operator_read_only }
      : {};
    const common = { full_name: form.full_name.trim(), phone: form.phone.trim(), phone_is_whatsapp: form.phone_is_whatsapp, phone_is_telegram: form.contacts === null && form.phone_is_telegram, ...(form.contacts === null ? {} : {contacts: form.contacts}), receive_system_alerts: form.receive_system_alerts, ...scope };
    try {
      if (editing) {
        const { data } = await apiClient.patch<Member>(`/auth/members/${editing.id}/`, { ...common, ...(roleLocked ? {} : { role: form.role }) });
        setMembers(list => list.map(item => item.id === data.id ? data : item));
        showToast(t("members.saved"), "success");
      } else {
        const { data } = await apiClient.post<Member>("/auth/members/create/", { ...common, role: form.role, email: form.email.trim(), password: form.password, password_confirm: form.password_confirm });
        setMembers(list => [...list, data]);
        showToast(t("members.created"), "success");
      }
      setFormOpen(false);
      setEmail("");
      setActivityRevision(value => value + 1);
    } catch (error) {
      setFormError(memberError(error, t("members.saveError")));
    } finally { setSaving(false); }
  };

  const toggleActive = async (member: Member) => {
    if (member.is_active && !window.confirm(t("members.confirmDeactivate", { name: member.full_name }))) return;
    try {
      const { data } = await apiClient.patch<Member>(`/auth/members/${member.id}/`, { is_active: !member.is_active });
      setMembers(list => list.map(item => item.id === data.id ? data : item));
      showToast(t("members.statusChanged"), "success");
      setActivityRevision(value => value + 1);
    } catch (error) {
      showToast(memberError(error, t("members.saveError")), "error");
    }
  };

  const segmentChips = (member: Member) => {
    if (!scopedRoles.includes(member.role)) return <span className="member-chip is-all">{t("members.allSegments")}</span>;
    const codes = member.role === "veterinarian" ? [VETERINARY_SEGMENT, ...(member.segments || []).filter(code => code !== VETERINARY_SEGMENT)] : member.segments || [];
    if (!codes.length) return <span className="member-chip is-empty">{t("members.noSegments")}</span>;
    return <>{codes.map(code => <span key={code} className="member-chip">{t(`segment.${code}` as TranslationKey)}</span>)}{member.operator_read_only && <span className="member-chip is-muted">{t("members.readOnly")}</span>}</>;
  };
  const retry = useCallback(() => { setLoading(true); setAttempt(value => value + 1); }, []);

  return <section className="settings-section members-dashboard" aria-labelledby="members-title">
    {!embedded && <header className="settings-tab-heading settings-tab-heading-rural">
      <span className="settings-tab-heading-icon"><Users size={25} aria-hidden="true"/></span>
      <div className="settings-tab-heading-copy"><h2>{t("members.title")}</h2><p>{t("members.description")}</p></div>
    </header>}
    <section className="subscription-overview" aria-label={t("members.title")}>
      <div className="subscription-overview-item"><Users size={22} aria-hidden="true"/><div>
        <strong>{loading || loadError ? "—" : counts.active}</strong><span>{t("members.dashboard.active")}</span>
      </div></div>
      <div className="subscription-overview-item"><UserRoundMinus size={22} aria-hidden="true"/><div>
        <strong>{loading || loadError ? "—" : counts.inactive}</strong><span>{t("members.dashboard.inactive")}</span>
      </div></div>
      <div className="subscription-overview-item"><ShieldCheck size={22} aria-hidden="true"/><div>
        <strong>{loading || loadError ? "—" : adminCount}</strong><span>{t("members.dashboard.admins")}</span>
      </div></div>
      <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2" onClick={() => setGuideOpen(true)}><ShieldCheck size={16} aria-hidden="true"/>{t("members.rolesGuide")}</button>
    </section>

    <div className="members-dashboard-grid">
      <div className="members-dashboard-stack">
        <section className="subscription-dashboard-card" aria-labelledby="members-title">
          <header className="members-list-header">
            <div className="subscription-dashboard-heading"><Users size={22} aria-hidden="true"/><h2 id="members-title">{t("members.dashboard.list")}</h2></div>
            <div className="members-list-tools">
              <label className="settings-search"><Search size={16} aria-hidden="true"/><span className="visually-hidden">{t("members.search")}</span>
                <input type="search" value={search} placeholder={t("members.search")} onChange={event => { setSearch(event.target.value); setPage(0); }}/>
              </label>
              <button type="button" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2" aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(value => !value)}><FilterIcon size={16} aria-hidden="true"/>{t("members.dashboard.filters")}</button>
            </div>
          </header>
          {filtersOpen && <div className="settings-chips" role="group" aria-label={t("members.dashboard.filters")}>
            {(["active", "inactive", "all"] as Filter[]).map(value => <button key={value} type="button" className={`settings-chip ${filter === value ? "is-active" : ""}`} aria-pressed={filter === value}
              onClick={() => { setFilter(value); setPage(0); }}>
              {t(`members.filter.${value}` as TranslationKey)} <span className="tabular-nums">{counts[value]}</span>
            </button>)}
          </div>}
          {!loading && !canManage && !loadError && <p className="settings-note">{t("members.adminOnly")}</p>}
          {loading ? <div className="settings-state" role="status">{t("operatorScope.loading")}</div>
            : loadError ? <div className="settings-state is-error" role="alert">{loadError}<button type="button" className="btn btn-link btn-sm" onClick={retry}>{t("members.retry")}</button></div>
            : !visible.length ? <div className="settings-state">{members.length ? t("members.emptyFilter") : t("members.empty")}</div>
            : <>
              <div className="members-table" role="table" aria-label={t("members.dashboard.list")}>
                <div className="members-table-row members-table-heading" role="row">
                  <span role="columnheader">{t("members.form.name")}</span><span role="columnheader">{t("members.form.email")}</span>
                  <span role="columnheader">{t("members.form.role")}</span><span role="columnheader">{t("subscription.status")}</span>
                  {canManage && <span role="columnheader">{t("members.dashboard.actions")}</span>}
                </div>
                {currentRows.map(member => <div key={member.id} className="members-table-row" role="row">
                  <div role="cell" className="members-table-person">
                    <span className="member-avatar" aria-hidden="true">{getInitials(member.full_name || member.email)}</span>
                    <div><div className="member-name">{member.full_name || member.email}
                      {member.id === me?.id && <span className="member-tag">{t("members.you")}</span>}
                      {member.organization_responsible && <span className="member-tag">{t("members.responsible")}</span>}
                    </div><div className="member-chips">{segmentChips(member)}</div></div>
                  </div>
                  <div role="cell" className="member-meta">{member.email}</div>
                  <div role="cell"><span className={`members-role-pill ${member.role === "admin" ? "is-admin" : ""}`}>{t(roleLabelKey[member.role] || "role.operator")}</span></div>
                  <div role="cell"><span className={`member-status ${member.is_active ? "is-on" : "is-off"}`}>{member.is_active ? t("members.active") : t("members.inactive")}</span></div>
                  {canManage && <div role="cell" className="members-row-controls"><details className="members-row-menu">
                    <summary className="btn btn-outline-secondary btn-sm" aria-label={t("members.dashboard.rowActions", { name: member.full_name || member.email })}><Ellipsis size={17} aria-hidden="true"/></summary>
                    <div className="members-row-menu-items">
                      <button type="button" className="btn btn-outline-secondary btn-sm" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); openEdit(member); }}>{t("members.edit")}</button>
                      {member.id !== me?.id && !member.organization_responsible && <button type="button" className={`btn btn-sm ${member.is_active ? "btn-outline-danger" : "btn-outline-success"}`}
                        onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); void toggleActive(member); }}>
                        {member.is_active ? t("members.deactivate") : t("members.activate")}
                      </button>}
                    </div>
                  </details></div>}
                </div>)}
              </div>
              <nav className="members-pages" aria-label={t("members.dashboard.pagination")}>
                <button type="button" className="btn btn-outline-secondary btn-sm" aria-label={t("members.dashboard.previous")} disabled={activePage === 0} onClick={() => setPage(activePage - 1)}><ChevronLeft size={16} aria-hidden="true"/></button>
                <span className="tabular-nums">{activePage + 1} / {lastPage + 1}</span>
                <button type="button" className="btn btn-outline-secondary btn-sm" aria-label={t("members.dashboard.next")} disabled={activePage === lastPage} onClick={() => setPage(activePage + 1)}><ChevronRight size={16} aria-hidden="true"/></button>
              </nav>
            </>}
        </section>
        {canManage && <section className="subscription-dashboard-card" aria-labelledby="member-activity-title">
          <header className="settings-section-header">
            <div className="subscription-dashboard-heading"><History size={21} aria-hidden="true"/><h2 id="member-activity-title">{t("members.dashboard.activity")}</h2></div>
            {!!activity?.length && <button type="button" className="btn btn-outline-secondary btn-sm" aria-expanded={moreActivity} onClick={() => setMoreActivity(value => !value)}>{t(moreActivity ? "members.dashboard.recent" : "members.dashboard.more")}</button>}
          </header>
          {activityFailed ? <div role="alert">{t("members.dashboard.activityError")} <button type="button" className="btn btn-link btn-sm" onClick={() => setActivityRevision(value => value + 1)}>{t("members.retry")}</button></div> :
            activity === null ? <p className="settings-note" role="status">{t("operatorScope.loading")}</p> :
            !activity.length ? <p className="settings-note">{t("members.dashboard.noActivity")}</p> :
            <ul className="members-activity list-unstyled mb-0">{(moreActivity ? activity : activity.slice(0, 3)).map(event => {
              const name = members.find(member => member.id === event.object_id)?.full_name || t("members.dashboard.member");
              const created = event.action === "create";
              const Icon = created ? UserRoundPlus : ShieldCheck;
              return <li key={event.id}><Icon size={16} aria-hidden="true"/>
                <span>{t(created ? "members.dashboard.memberCreated" : "members.dashboard.memberUpdated", { name })}</span>
                <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString(language, { dateStyle: "short", timeStyle: "short" })}</time>
              </li>;
            })}</ul>}
        </section>}
      </div>
      <aside className="members-dashboard-stack">
        {canManage && <section className="subscription-dashboard-card subscription-payment-panel">
          <header className="subscription-payment-heading"><UserRoundPlus size={23} aria-hidden="true"/><div><h2>{t("members.form.createTitle")}</h2><p>{t("members.dashboard.createHint")}</p></div></header>
          <form className="subscription-payment-body" onSubmit={event => { event.preventDefault(); openCreate(email); }}>
            <div><label className="form-label" htmlFor="members-quick-email">{t("members.form.email")}</label>
              <input type="email" id="members-quick-email" className="form-control" autoComplete="off" value={email} onChange={event => setEmail(event.target.value)}/>
            </div>
            <button type="submit" className="btn btn-primary d-inline-flex align-items-center justify-content-center gap-2"><Plus size={16} aria-hidden="true"/>{t("members.new")}</button>
          </form>
        </section>}
        <section className="subscription-dashboard-card organization-help">
          <div className="subscription-dashboard-heading"><Headphones size={23} aria-hidden="true"/><h2>{t("subscription.billingHelp")}</h2></div>
          <Link href="/home/suporte" className="btn btn-outline-secondary btn-sm align-self-start">{t("settings.orgDashboard.support")}</Link>
        </section>
      </aside>
    </div>

    <Modal isOpen={formOpen} onClose={() => !saving && setFormOpen(false)} title={editing ? t("members.form.editTitle") : t("members.form.createTitle")} maxWidth="max-w-2xl"
      footer={<div className="d-flex justify-content-end gap-2 w-100">
        <button type="button" className="btn btn-outline-secondary" onClick={() => setFormOpen(false)} disabled={saving}>{t("members.form.cancel")}</button>
        <button type="submit" form="member-form" className="btn btn-primary" disabled={saving}>{saving ? t("operatorScope.loading") : editing ? t("members.form.save") : t("members.form.create")}</button>
      </div>}>
      <form id="member-form" className="member-form" onSubmit={save} noValidate>
        {formError && <div className="alert alert-danger py-2 small" role="alert">{formError}</div>}
        <fieldset>
          <legend><UserRound size={16}/>{t("members.form.identity")}</legend>
          <div className="row g-3">
            <div className="col-md-6"><label className="form-label" htmlFor="member-name">{t("members.form.name")}</label><input id="member-name" className="form-control" required maxLength={150} value={form.full_name} onChange={event => setForm({ ...form, full_name: event.target.value })}/></div>
            <div className="col-md-6"><label className="form-label" htmlFor="member-email">{t("members.form.email")}</label><input id="member-email" type="email" className="form-control" required disabled={!!editing} value={form.email} onChange={event => setForm({ ...form, email: event.target.value })}/></div>
            <div className="col-md-6"><label className="form-label" htmlFor="member-phone">{t("members.form.phone")}</label><input id="member-phone" type="tel" className="form-control" maxLength={30} value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })}/></div>
            <div className="col-12"><WhatsAppContactOptions showPhoneOptions={form.contacts === null} value={form} onChange={value => setForm({ ...form, ...value })}/></div>
            <div className="col-12"><UserContacts contacts={form.contacts} defaults={() => initialContacts(form.email, form.phone, form.phone_is_whatsapp, form.phone_is_telegram)} onChange={contacts => setForm({...form, contacts})} /></div>
          </div>
        </fieldset>
        <fieldset>
          <legend><ShieldCheck size={16}/>{t("members.form.role")}</legend>
          {roleLocked && <p className="settings-note">{t("members.form.lockedRole")}</p>}
          <div className="role-cards" role="radiogroup" aria-label={t("members.form.role")}>
            {roles.map(role => <label key={role} className={`role-card ${form.role === role ? "is-selected" : ""}`}>
              <input type="radio" name="member-role" value={role} checked={form.role === role} disabled={roleLocked} onChange={() => setRole(role)}/>
              <span><strong>{t(roleLabelKey[role])}</strong><small>{t(roleDescKey[role])}</small></span>
            </label>)}
          </div>
          <p className="settings-note mt-2 mb-0">{t("members.form.externalChannelsNote")}</p>
        </fieldset>
        {scopedRoles.includes(form.role) && <OperatorScopeOptions role={form.role} value={form} disabled={saving} onChange={value => setForm({ ...form, ...value })}/>}
        {!editing && <fieldset>
          <legend>{t("members.form.password")}</legend>
          <p className="settings-note">{t("members.form.passwordHint")}</p>
          <div className="row g-3">
            <div className="col-md-6"><label className="form-label" htmlFor="member-password">{t("members.form.newPassword")}</label><input id="member-password" type="password" autoComplete="new-password" minLength={8} required className="form-control" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })}/></div>
            <div className="col-md-6"><label className="form-label" htmlFor="member-password-confirm">{t("members.form.confirmPassword")}</label><input id="member-password-confirm" type="password" autoComplete="new-password" required className="form-control" value={form.password_confirm} onChange={event => setForm({ ...form, password_confirm: event.target.value })}/></div>
          </div>
        </fieldset>}
      </form>
    </Modal>

    <Modal isOpen={guideOpen} onClose={() => setGuideOpen(false)} title={t("members.rolesGuide")}>
      <div className="d-grid gap-2">{roles.map(role => <article key={role} className="role-card is-static"><span><strong>{t(roleLabelKey[role])}</strong><small>{t(roleDescKey[role])}</small></span></article>)}</div>
    </Modal>
  </section>;
}
