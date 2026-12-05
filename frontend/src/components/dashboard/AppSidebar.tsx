"use client";

import "./dashboard.css";
import { useEffect, useState, type ComponentType } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Wheat,
  Bird,
  Bot,
  CircleDollarSign,
  BadgePercent,
  Icon,
  PanelsTopLeft,
  Settings,
  Headphones,
  Sprout,
  Stethoscope,
  Warehouse,
  X,
  ChevronLeft,
  ChevronRight,
  type LucideProps,
} from "lucide-react";
import { barn, pigHead } from "@lucide/lab";
import {canAccessOrganizationPath, type OrganizationAccess} from "@/services/organizationAccess";
import apiClient from "@/services/api";
import { BullIcon, LactationIcon } from "@/components/cattle/CattleIcons";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";

interface SidebarOrganization {
  name: string;
}

type SidebarIcon = ComponentType<LucideProps>;

interface SidebarItem {
  title: string;
  href: string;
  icon: SidebarIcon;
  iconTone: "emerald" | "lime" | "rose" | "amber" | "sky" | "teal" | "orange" | "gold" | "earth" | "violet" | "blue" | "cyan";
  requiresAffiliate?: boolean;
  underDevelopment?: boolean;
}

interface SidebarSection {
  label: string;
  items: SidebarItem[];
}

const PigIcon: SidebarIcon = (props) => <Icon iconNode={pigHead} {...props} />;

const BarnIcon: SidebarIcon = (props) => <Icon iconNode={barn} {...props} />;

const sidebarSections: SidebarSection[] = [
  {
    label: "Operação",
    items: [
      { title: "Dashboard", href: "/home", icon: PanelsTopLeft, iconTone: "emerald" },
      { title: "Agenda", href: "/home/agenda", icon: CalendarDays, iconTone: "blue" },
    ],
  },
  {
    label: "Segmentos",
    items: [
      { title: "Plantações", href: "/home/plantacoes", icon: Sprout, iconTone: "lime" },
      { title: "Suinocultura", href: "/home/seguimento/suinos", icon: PigIcon, iconTone: "rose" },
      { title: "Tratos bovinos", href: "/home/seguimento/gado-de-corte/racao/tratos", icon: Wheat, iconTone: "amber" },
      { title: "Gado de corte", href: "/home/seguimento/gado-de-corte", icon: BullIcon, iconTone: "amber" },
      { title: "Pecuária leiteira", href: "/home/seguimento/pecuaria-leiteira", icon: LactationIcon, iconTone: "cyan" },
      { title: "Aves", href: "/home/seguimento/aves", icon: Bird, iconTone: "sky", underDevelopment: true },
      { title: "Área do veterinário", href: "/home/veterinario", icon: Stethoscope, iconTone: "teal" },
    ],
  },
  {
    label: "Gestão",
    items: [
      { title: "Estoque", href: "/home/estoque/resumo", icon: Warehouse, iconTone: "orange" },
      { title: "Financeiro", href: "/home/financeiro", icon: CircleDollarSign, iconTone: "gold" },
      { title: "Estrutura da fazenda", href: "/home/estrutura", icon: BarnIcon, iconTone: "earth" },
    ],
  },
  {
    label: "Inteligência",
    items: [
      { title: "Assistente IA", href: "/home/assistente-ia", icon: Bot, iconTone: "violet" },
    ],
  },
  {
    label: "Administração",
    items: [
      { title: "Área do parceiro", href: "/home/afiliados", icon: BadgePercent, iconTone: "cyan", requiresAffiliate: true },
    ],
  },
];

interface AppSidebarProps {
  access?: OrganizationAccess | null;
  isOpen?: boolean;
  onClose?: () => void;
  /** Desktop only: icons-only rail; the drawer below 992px always shows labels. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

export function AppSidebar({ isOpen, onClose, access = null, collapsed = false, onToggleCollapsed }: AppSidebarProps) {
  const pathname = usePathname();
  const { t } = useOrganizationLocale();
  const [organization, setOrganization] = useState<SidebarOrganization | null>(null);
  const [isAffiliate, setIsAffiliate] = useState(false);

  const isActive = (href: string) => {
    if (href === "/home") return pathname === href;
    if (href === "/home/estoque/resumo") return pathname.startsWith("/home/estoque");
    return pathname === href || pathname.startsWith(`${href}/`);
  };
  const sectionLabels: Record<string, TranslationKey> = {
    Operação: "sidebar.sections.operation",
    Segmentos: "sidebar.sections.segments",
    Gestão: "sidebar.sections.management",
    Inteligência: "sidebar.sections.intelligence",
    Administração: "sidebar.sections.administration",
  };
  const itemLabels: Record<string, TranslationKey> = {
    Dashboard: "sidebar.dashboard",
    Agenda: "sidebar.agenda",
    Plantações: "sidebar.plantations",
    Suinocultura: "sidebar.swine",
    "Tratos bovinos": "sidebar.cattleFeeding",
    "Gado de corte": "sidebar.beefCattle",
    "Pecuária leiteira": "sidebar.dairy",
    Aves: "sidebar.birds",
    "Área do veterinário": "sidebar.veterinary",
    Estoque: "sidebar.inventory",
    Financeiro: "sidebar.finance",
    "Estrutura da fazenda": "sidebar.farmStructure",
    "Assistente IA": "sidebar.aiAssistant",
    "Área do parceiro": "sidebar.affiliate",
  };

  useEffect(() => {
    if (window.innerWidth < 992 && onClose) onClose();
  }, [pathname, onClose]);

  useEffect(() => {
    let active = true;
    apiClient
      .get<SidebarOrganization>("/organizations/me/")
      .then(({ data }) => {
        if (active) setOrganization(data);
      })
      .catch(() => {
        // Keep navigation available when organization data cannot be loaded.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get<{ is_affiliate: boolean }>("/auth/me/")
      .then(({ data }) => {
        if (active) setIsAffiliate(data.is_affiliate === true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <aside
      id="dashboard-sidebar"
      className={`dashboard-sidebar text-white ${isOpen ? "show" : ""} ${collapsed ? "collapsed" : ""}`}
      aria-label={t("sidebar.aria")}
    >
      {onToggleCollapsed && (
        <button
          type="button"
          className="sidebar-collapse-toggle"
          onClick={onToggleCollapsed}
          aria-controls="dashboard-sidebar"
          aria-expanded={!collapsed}
          aria-label={t(collapsed ? "sidebar.expand" : "sidebar.collapse")}
          title={t(collapsed ? "sidebar.expand" : "sidebar.collapse")}
        >
          {collapsed ? <ChevronRight size={14} strokeWidth={2.4} aria-hidden="true" /> : <ChevronLeft size={14} strokeWidth={2.4} aria-hidden="true" />}
        </button>
      )}
      <header className="sidebar-brand">
        <div className="sidebar-brand-mark" aria-hidden="true">
          <Image
            src="/logo_agro_leaf.png"
            alt=""
            width={42}
            height={42}
            priority
          />
        </div>
        <div className="sidebar-brand-copy">
          <strong>Fazenda Mais</strong>
          <span title={organization?.name}>{organization?.name || t("sidebar.organizationFallback")}</span>
        </div>
        <button
          type="button"
          className="sidebar-close d-lg-none"
          onClick={onClose}
          aria-label={t("sidebar.close")}
        >
          <X size={22} />
        </button>
      </header>

      <div className="sidebar-nav-container">
        <nav className="sidebar-navigation" aria-label={t("sidebar.areas")}>
          {sidebarSections.filter(section => section.items.some(item => (item.href !== "/home/seguimento/gado-de-corte/racao/tratos" || access?.role === "operator") && (!item.requiresAffiliate || isAffiliate) && canAccessOrganizationPath(access,item.href))).map((section) => (
            <section className="sidebar-section" key={section.label} aria-labelledby={`sidebar-${section.label}`}>
              <h2 id={`sidebar-${section.label}`}>{t(sectionLabels[section.label])}</h2>
              <div className="sidebar-section-items">
                {section.items.filter((item) => (item.href !== "/home/seguimento/gado-de-corte/racao/tratos" || access?.role === "operator") && (!item.requiresAffiliate || isAffiliate) && canAccessOrganizationPath(access,item.href)).map((item) => {
                  const active = isActive(item.href);
                  return (
                    <div key={item.href}>
                    <Link
                      href={item.href}
                      className={`sidebar-link ${active ? "active" : ""}`}
                      onClick={onClose}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? t(itemLabels[item.title]) : undefined}
                    >
                      <span className={`sidebar-link-icon tone-${item.iconTone}`} aria-hidden="true">
                        <item.icon size={19} strokeWidth={1.8} />
                      </span>
                      <span className="sidebar-link-label">{t(itemLabels[item.title])}</span>
                      {item.underDevelopment && (
                        <span className="sidebar-link-badge">{t("sidebar.comingSoon")}</span>
                      )}
                    </Link>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>
        <footer className="sidebar-footer">
          <Link href="/home/suporte" className={`sidebar-link sidebar-settings-link ${isActive("/home/suporte") ? "active" : ""}`} onClick={onClose} aria-current={isActive("/home/suporte") ? "page" : undefined} title={collapsed ? t("sidebar.support") : undefined}>
            <span className="sidebar-link-icon" aria-hidden="true"><Headphones size={19} /></span><span className="sidebar-link-label">{t("sidebar.support")}</span>
          </Link>
          {access?.role !== "operator" && <Link
            href="/home/settings"
            className={`sidebar-link sidebar-settings-link ${isActive("/home/settings") ? "active" : ""}`}
            onClick={onClose}
            aria-current={isActive("/home/settings") ? "page" : undefined}
            title={collapsed ? t("sidebar.settings") : undefined}
          >
            <span className="sidebar-link-icon" aria-hidden="true">
              <Settings size={19} strokeWidth={isActive("/home/settings") ? 2.3 : 2} />
            </span>
            <span className="sidebar-link-label">{t("sidebar.settings")}</span>
          </Link>}
        </footer>
      </div>
    </aside>
  );
}
