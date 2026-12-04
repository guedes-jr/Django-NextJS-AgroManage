"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { User, LogOut, ChevronDown, Menu } from "lucide-react";
import { ForcePasswordModal } from "@/components/auth/ForcePasswordModal";
import { ContextualBackButton } from "@/components/navigation/ContextualBackButton";
import { NotificationBell } from "@/components/notifications";
import { NavbarSearch } from "./NavbarSearch";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { clearPwaReads } from "@/services/pwaOfflineRead";

interface UserData {
  id: number;
  email: string;
  full_name: string;
  role: string;
  force_password_change?: boolean;
}

const getStoredUser = (): UserData | null => {
  if (typeof window === 'undefined') return null;
  const userData = localStorage.getItem("user");
  if (userData) {
    try {
      return JSON.parse(userData);
    } catch (e) {
      return null;
    }
  }
  return null;
};

const roleConfig: Record<string, { label: TranslationKey; color: string; bg: string }> = {
  admin: { label: "role.admin", color: "#1e40af", bg: "#dbeafe" },
  manager: { label: "role.manager", color: "#166534", bg: "#dcfce7" },
  veterinarian: { label: "users.role.veterinarian", color: "#0f766e", bg: "#ccfbf1" },
  operator: { label: "role.operator", color: "#374151", bg: "#f3f4f6" },
};

interface TopBarProps {
  onMenuClick?: () => void;
  isMenuOpen?: boolean;
}

export function TopBar({ onMenuClick, isMenuOpen = false }: TopBarProps) {
  const router = useRouter();
  const access = useOrganizationAccess();
  const { t } = useOrganizationLocale();
  const [user, setUser] = useState<UserData | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    setUser(getStoredUser());
  }, []);

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      clearPwaReads(localStorage);
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      localStorage.removeItem("user");
    }
    router.push("/login");
  };

  const roleAttr = roleConfig[access?.role || user?.role?.toLowerCase() || "operator"] || roleConfig.operator;

  const handlePasswordChanged = () => {
    if (user) {
      const updatedUser = { ...user, force_password_change: false };
      setUser(updatedUser);
      if (typeof window !== 'undefined') {
        localStorage.setItem("user", JSON.stringify(updatedUser));
      }
    }
  };

  return (
    <>
    {user?.force_password_change && <ForcePasswordModal onSuccess={handlePasswordChanged} />}
    <header 
      className="d-flex justify-content-between align-items-center p-3 px-4 shadow-sm"
      style={{ background: 'var(--background)', zIndex: 10, borderBottom: '1px solid var(--border)' }}
    >
      <div className="d-flex align-items-center gap-2">
        <button 
          type="button"
          className="btn btn-link p-0 d-lg-none text-foreground" 
          onClick={onMenuClick}
          aria-label={t("topbar.openMenu")}
          aria-controls="dashboard-sidebar"
          aria-expanded={isMenuOpen}
        >
          <Menu size={24} />
        </button>
        <ContextualBackButton area="home" />
        <div className="d-none d-lg-block">
          {/* Breadcrumb placeholders or empty for page context */}
        </div>
      </div>

      {/* Central Search Bar */}
      <div className="flex-grow-1 d-flex justify-content-center px-2 px-md-4" style={{ minWidth: 0 }}>
        <NavbarSearch />
      </div>

      <div className="d-flex align-items-center gap-3">
        {/* Notifications */}
        <NotificationBell />

        {/* User Profile */}
        <div className="position-relative ms-2">
          <button 
            className="btn btn-link text-decoration-none p-0 d-flex align-items-center gap-2"
            onClick={() => setShowDropdown(!showDropdown)}
          >
            <div 
              className="rounded-circle d-flex align-items-center justify-content-center text-white fw-bold shadow-sm"
              style={{ width: '38px', height: '38px', background: 'oklch(0.25 0.08 145)', fontSize: '0.8rem' }}
            >
              AG
            </div>
            <div className="d-flex align-items-center gap-1 d-none d-sm-flex">
              <span className="fw-semibold text-foreground" style={{ fontSize: '0.9rem' }}>
                Admin
              </span>
              <ChevronDown size={14} className="text-muted-foreground" />
            </div>
          </button>


          {/* Dropdown Menu */}
          {showDropdown && (
            <div 
              className="position-absolute end-0 mt-2 shadow-lg border border-border py-2"
              style={{ background: 'var(--background)', width: '200px', zIndex: 1000, borderRadius: '12px' }}
            >
              <div className="px-3 py-2 border-bottom border-border mb-1 d-sm-none">
                <span className="fw-semibold d-block text-foreground" style={{ fontSize: '0.875rem' }}>
                  {user?.full_name || t("users.columnUser")}
                </span>
                <span 
                   className="rounded-pill fw-bold d-inline-block" 
                   style={{ 
                     fontSize: '0.65rem', 
                     backgroundColor: roleAttr.bg, 
                     color: roleAttr.color,
                     padding: '4px 12px' // Increased padding as requested
                   }}
                >
                  {t(roleAttr.label)}
                </span>
              </div>
              <button 
                onClick={() => { router.push('/home/profile'); setShowDropdown(false); }}
                className="w-100 btn btn-link text-decoration-none text-start px-3 py-2 text-muted-foreground hover-bg-muted hover-text-foreground transition-colors d-flex align-items-center gap-2"
              >
                <User size={16} /> {t("topbar.profile")}
              </button>
              <button 
                onClick={handleLogout}
                className="w-100 btn btn-link text-decoration-none text-start px-3 py-2 mt-1 text-danger hover-bg-danger/10 transition-colors border-top border-border rounded-0 d-flex align-items-center gap-2"
              >
                <LogOut size={16} /> {t("topbar.logout")}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
    </>
  );
}
