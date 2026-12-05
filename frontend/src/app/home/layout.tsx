"use client";

import { usePathname, useRouter } from "next/navigation";
import { getOrganizationAccess, canAccessOrganizationPath, stagePath, type OrganizationAccess, SUSPENDED_PATH, ONBOARDING_PATH, SETUP_PATH, VETERINARY_PATH, ACCESS_CHANGED_EVENT } from "@/services/organizationAccess";
import { PlanLimitAlert } from "@/components/billing/PlanLimitAlert";
import { TrialBanner } from "@/components/onboarding/TrialBanner";
import { WelcomeTour } from "@/components/onboarding/WelcomeTour";
import Link from "next/link";
import { OrganizationAccessContext } from "@/components/auth/OrganizationAccessContext";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppSidebar } from "@/components/dashboard/AppSidebar";
import { TopBar } from "@/components/dashboard/TopBar";
import { SupportAccessBanner } from "@/components/platform/SupportAccessBanner";
import { ClientAnnouncementBanner } from "@/components/platform/ClientAnnouncementBanner";
import { NotificationProvider } from "@/components/notifications";
import CampaignAlertBanner from "@/components/notifications/CampaignAlertBanner";
import { OrganizationLocaleProvider, useOrganizationLocale } from "@/lib/locale";
import { isAxiosError } from "axios";
import { DairyOutboxStatus } from "@/components/pwa/DairyOutboxStatus";

const SIDEBAR_COLLAPSED_KEY = "fm.sidebarCollapsed";
const SIDEBAR_COLLAPSED_EVENT = "fm:sidebar-collapsed";

function readSidebarCollapsed() {
  try { return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1"; } catch { return false; }
}

function writeSidebarCollapsed(value: boolean) {
  try { window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, value ? "1" : "0"); } catch { /* storage unavailable: preference not kept */ }
  window.dispatchEvent(new Event(SIDEBAR_COLLAPSED_EVENT));
}

function subscribeSidebarCollapsed(onChange: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === SIDEBAR_COLLAPSED_KEY) onChange(); };
  window.addEventListener(SIDEBAR_COLLAPSED_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SIDEBAR_COLLAPSED_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export default function HomeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <OrganizationLocaleProvider><HomeLayoutContent>{children}</HomeLayoutContent></OrganizationLocaleProvider>;
}

function HomeLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useOrganizationLocale();
  const [access,setAccess] = useState<OrganizationAccess | null>(null);
  const [accessLoading,setAccessLoading] = useState(true);
  const [accessError,setAccessError] = useState(false);
  useEffect(() => {
    if (!navigator.onLine || !("serviceWorker" in navigator)
      || !["/home/agenda", "/home/seguimento/pecuaria-leiteira/leite"].includes(pathname)) return;
    navigator.serviceWorker.controller?.postMessage({ kind: "prepare-offline-page", path: pathname });
  }, [pathname]);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      getOrganizationAccess().then(value => {
        if (active) { setAccess(value); setAccessError(false); }
      }).catch(error => {
        if (isAxiosError(error) && !error.response && !navigator.onLine) return;
        if (active) { setAccess(null); setAccessError(true); }
      }).finally(() => { if (active) setAccessLoading(false); });
    };
    refresh();
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener(ACCESS_CHANGED_EVENT, refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener(ACCESS_CHANGED_EVENT, refresh);
    };
  }, []);
  // Blocking stage (first access, free trial over, suspended): every route goes to its page and
  // back home once it is resolved.
  const stage = stagePath(access);
  useEffect(() => {
    if (stage && pathname !== stage) router.replace(stage);
    if (!stage && access && (pathname === SUSPENDED_PATH || pathname === ONBOARDING_PATH || pathname === SETUP_PATH)) router.replace("/home");
  }, [access, stage, pathname, router]);
  useEffect(() => {
    // A veterinarian without other segments works only in the Área do veterinário.
    if (access?.role === "veterinarian" && pathname === "/home" && !(access.segments || []).some(code => code !== "area-veterinario")) router.replace(VETERINARY_PATH);
  }, [access, pathname, router]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Desktop preference kept in the browser so the rail survives navigation, new visits and other tabs.
  const isSidebarCollapsed = useSyncExternalStore(subscribeSidebarCollapsed, readSidebarCollapsed, () => false);
  const toggleSidebarCollapsed = useCallback(() => writeSidebarCollapsed(!readSidebarCollapsed()), []);
  const openSidebar = useCallback(() => setIsSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);

  useEffect(() => {
    if (!isSidebarOpen) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSidebar();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [closeSidebar, isSidebarOpen]);

  if (stage) {
    // No sidebar, search, notifications or banners: nothing else is reachable (API answers 402).
    return <OrganizationAccessContext.Provider value={access}><div className="app-workspace" style={{ minHeight: "100dvh", background: "var(--background)" }}>
      <main className="workspace-content">{pathname === stage ? children : <p role="status">{t("layout.verifyingAccess")}</p>}</main>
    </div></OrganizationAccessContext.Provider>;
  }

  return (
    <OrganizationAccessContext.Provider value={access}><NotificationProvider><div className="app-workspace d-flex" style={{ minHeight: "100vh" }}>
      <AppSidebar access={access} isOpen={isSidebarOpen} onClose={closeSidebar} collapsed={isSidebarCollapsed} onToggleCollapsed={toggleSidebarCollapsed} />
      
      {/* Mobile Overlay */}
      {isSidebarOpen && (
        <div 
          className="sidebar-overlay d-lg-none" 
          onClick={closeSidebar}
        />
      )}

      <div className="workspace-body flex-grow-1 d-flex flex-column" style={{ background: "var(--background)", minWidth: 0 }}>
        <SupportAccessBanner />
        <ClientAnnouncementBanner />
        <TopBar onMenuClick={openSidebar} isMenuOpen={isSidebarOpen} />
        <main className="workspace-content flex-grow-1 overflow-auto">
          {!accessLoading && !accessError && <DairyOutboxStatus />}
          {!accessLoading && !accessError && <CampaignAlertBanner />}
          {!accessLoading && !accessError && <TrialBanner access={access} />}
          {!accessLoading && !accessError && !access?.access_stage && <PlanLimitAlert />}
          {accessLoading ? <p role="status">{t("layout.verifyingAccess")}</p> : accessError ? <div className="alert alert-danger" role="alert">{t("layout.permissionsError")}</div> : canAccessOrganizationPath(access,pathname) ? children : <div className="alert alert-info"><h1 className="h5">{t("layout.unauthorizedTitle")}</h1><p>{t("layout.unauthorizedDescription")}</p><Link href="/home" className="btn btn-success">{t("layout.backToDashboard")}</Link></div>}
        </main>
      </div>
      {access?.welcome_tour_pending && <WelcomeTour />}
    </div></NotificationProvider></OrganizationAccessContext.Provider>
  );
}
