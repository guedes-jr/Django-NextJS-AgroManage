"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Warehouse, CheckCircle2, AlertOctagon, Clock, BarChart3, Bird } from "lucide-react";
import { Icon } from "lucide-react";
import { cowHead, pigHead } from "@lucide/lab";
import { motion, AnimatePresence } from "framer-motion";
import { AnimalTechnicalSheetModal } from "@/components/animal/AnimalTechnicalSheetModal";
import { BatchTechnicalSheetModal } from "@/components/animal/BatchTechnicalSheetModal";
import { isAxiosError } from "axios";
import { apiClient } from "@/services/api";
import { registerOrQueue, REGISTRATION_OUTBOX_SYNCED } from "@/services/registrationOutbox";
import { dairyOutboxScope } from "@/services/dairyOutboxScope";
import { cattleService } from "@/services/cattleService";
import { useToast } from "@/components/ui/Toast";
import { useOrganizationLocale } from "@/lib/locale";
import "./animais.css";
import { AnimalFormModal } from "@/components/dashboard/AnimalFormModal";
import { EditAnimalModal } from "@/components/dashboard/EditAnimalModal";
import { Search, Edit2, Trash2, Activity, Tag, Eye } from "lucide-react";

// Helper for color-mix
const colorMix = (color: string, opacity: number) => `color-mix(in srgb, ${color}, transparent ${100 - opacity * 100}%)`;

type SpeciesType = "suinos" | "aves" | "bovinos";

interface SpeciesDashboardProps {
  species: SpeciesType;
}

interface KPICard {
  label: string;
  value: string | number;
  change?: string;
  icon: any;
  color: string;
  link?: string;
}

function KPIcon({ icon }: { icon: any }) {
  if (typeof icon === 'string') return <span style={{ fontSize: '1.25rem' }}>{icon}</span>;
  return icon;
}

export function SpeciesDashboard({ species }: SpeciesDashboardProps) {
  const { showToast } = useToast();
  const { language, t, organizationId } = useOrganizationLocale();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"inventory" | "reports" | "history">("inventory");
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [registrationScope, setRegistrationScope] = useState<string | null>(null);
  const [farms, setFarms] = useState<{ id: string; name: string }[]>([]);
  const [modalInitialData, setModalInitialData] = useState<{ categoria: string; sexo: string; isMatrixShortcut?: boolean; isSireShortcut?: boolean } | undefined>();

  // States for List and Edit/Delete
  const [searchTerm, setSearchTerm] = useState("");
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingAnimal, setEditingAnimal] = useState<any>(null);
  // Ficha Técnica: store the selected batch ID + which modal type to show
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null);
  const [selectedSheetType, setSelectedSheetType] = useState<"batch" | "matriz" | "reprodutor" | null>(null);

  const openTechnicalSheet = (row: any) => {
    const category = (row?.category || "").toLowerCase();
    const isMatriz = ["matriz", "marrã", "marra"].some(c => category.includes(c));
    const isReprodutor = ["reprodutor", "cachaço", "cacho", "touro"].some(c => category.includes(c));
    setSelectedSheetId(row.id);
    if (isMatriz) setSelectedSheetType("matriz");
    else if (isReprodutor) setSelectedSheetType("reprodutor");
    else setSelectedSheetType("batch");
  };

  const closeTechnicalSheet = () => {
    setSelectedSheetId(null);
    setSelectedSheetType(null);
  };

  const fetchAnimals = async () => {
    setLoading(true);
    try {
      const { data: response } = await apiClient.get("/livestock/batches/");
      const allBatches = response.results || response;
      setData(allBatches.filter((b: any) => b.species_code === species));
    } catch (err) {
      console.error("Error fetching animals:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnimals();
    window.addEventListener(REGISTRATION_OUTBOX_SYNCED, fetchAnimals);
    return () => window.removeEventListener(REGISTRATION_OUTBOX_SYNCED, fetchAnimals);
  }, [species]);
  useEffect(() => {
    const controller = new AbortController();
    const loadFarms = () => { void cattleService.farms(controller.signal).then(setFarms).catch(() => undefined); };
    loadFarms();
    window.addEventListener("online", loadFarms);
    return () => { controller.abort(); window.removeEventListener("online", loadFarms); };
  }, [organizationId]);

  const handleSaveAnimals = async (payload: any[], farmId: string) => {
    try {
      const PHASE_LABELS: Record<string, string> = {
        creche: t("livestock.labor.sector.nursery"),
        crescimento: t("livestock.labor.sector.growth"),
        engorda: t("livestock.labor.sector.finishing"),
      };

      const formattedPayload = payload.map(row => ({
        farm_id: farmId,
        batch_code: row.numero,
        quantity: parseInt(row.quantidade, 10) || 1,
        name: row.nome || "",
        category: row.categoria,
        gender: row.sexo === "Macho" ? "M" : (row.sexo === "Femea" || row.sexo === "Fêmea") ? "F" : row.sexo,
        origin: row.origem === "Comprado" ? "purchased" : row.origem === "Nascido" ? "born" : "donated",
        purchase_value: row.valor ? (parseFloat(row.valor) * (parseInt(row.quantidade, 10) || 1)) || null : null,
        avg_weight_kg: parseFloat(row.peso) || null,
        entry_date: (row.origem === "Comprado" ? row.dataCompra : row.nascimento) || new Date().toISOString().split('T')[0],
        birth_date: row.nascimento || null,
        status: "active",
        species_code_input: species,
        breed_name_input: row.raca,
        // Fase 2: enviar fase produtiva ao backend
        ...(row.faseAtual ? { phase: row.faseAtual } : {}),
      }));

      // Montar mensagem de sucesso com informação de fase
      const fasesMensagem = formattedPayload
        .filter(r => r.phase)
        .map(r => PHASE_LABELS[r.phase] || r.phase);
      const uniqueFases = [...new Set(fasesMensagem)];

      const status = await registerOrQueue(registrationScope, "group", formattedPayload);
      if (status === "queued") {
        showToast(t("dairy.worksheet.queueSaved"), "success", 15000);
        setIsModalOpen(false);
        return true;
      }
      const successMsg = uniqueFases.length > 0
        ? t("livestock.registration.savedForPhases", { phases: uniqueFases.join(", ") })
        : t("livestock.registration.saved");
      showToast(successMsg, "success", 15000);
      await fetchAnimals();
      setIsModalOpen(false);
      return true;
    } catch (err: any) {
      console.error("Error saving animals:", err);
      console.error("Full error object:", {
        status: err.response?.status,
        data: err.response?.data,
        message: err.message,
      });

      // Extract error message from response
      let errorMessage = t("livestock.registration.saveFailed");

      // Try to extract error from different response formats
      if (err.response?.data?.non_field_errors) {
        errorMessage = err.response.data.non_field_errors[0];
      } else if (err.response?.data?.detail) {
        errorMessage = err.response.data.detail;
      } else if (typeof err.response?.data === 'object') {
        // Try to extract from field-specific errors
        const errors = err.response.data;
        const errorEntries = Object.entries(errors)
          .filter(([key, val]: any) => val && (Array.isArray(val) || typeof val === 'string'))
          .map(([key, val]: any) => {
            const message = Array.isArray(val) ? val[0] : val;
            return `${key}: ${message}`;
          });

        if (errorEntries.length > 0) {
          errorMessage = errorEntries.join('\n');
        }
      } else if (err.message) {
        errorMessage = err.message;
      }

      showToast(errorMessage, "error", 15000);
      return false;
    }
  };

  const handleOpenModal = (kind: "female" | "male" | "batch") => {
    let categoria = "";
    let sexo = "Misto";
    let isMatrixShortcut = false;
    let isSireShortcut = false;

    if (species === "suinos") {
      if (kind === "female") { categoria = "Marrã"; sexo = "Femea"; isMatrixShortcut = true; }
      else if (kind === "male") { categoria = "Cachaço"; sexo = "Macho"; isSireShortcut = true; }
      else { categoria = "Terminação"; sexo = "Misto"; }
    } else if (species === "bovinos") {
      if (kind === "female") { categoria = "Matriz"; sexo = "Femea"; isMatrixShortcut = true; }
      else if (kind === "male") { categoria = "Touro"; sexo = "Macho"; isSireShortcut = true; }
      else { categoria = "Bezerro"; sexo = "Misto"; }
    } else if (species === "aves") {
      if (kind === "female") { categoria = "Poedeira"; sexo = "Femea"; isMatrixShortcut = true; }
      else if (kind === "male") { categoria = "Reprodutor"; sexo = "Macho"; isSireShortcut = true; }
      else { categoria = "Pinto"; sexo = "Misto"; }
    }

    setRegistrationScope(dairyOutboxScope(window.localStorage, organizationId));
    setModalInitialData({ categoria, sexo, isMatrixShortcut, isSireShortcut });
    setIsModalOpen(true);
  };

  const handleDeleteAnimal = async (id: number) => {
    if (!window.confirm(t("livestock.registration.deleteConfirm"))) return;
    try {
      await apiClient.delete(`/livestock/batches/${id}/`);
      showToast(t("livestock.registration.deleted"), "success");
      await fetchAnimals();
    } catch (err) {
      console.error("Error deleting animal:", err);
      const detail = isAxiosError<{ detail?: string }>(err) ? err.response?.data?.detail : undefined;
      showToast(typeof detail === "string" ? detail : t("livestock.registration.deleteFailed"), "error");
    }
  };

  const handleEditAnimal = (animal: any) => {
    setEditingAnimal(animal);
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (id: number, payload: any) => {
    try {
      await apiClient.patch(`/livestock/batches/${id}/`, payload);
      showToast(t("livestock.registration.updated"), "success");
      await fetchAnimals();
      setIsEditModalOpen(false);
    } catch (err: any) {
      console.error("Error updating animal:", err);
      let errorMessage = t("livestock.registration.updateFailed");
      if (err.response?.data?.detail) errorMessage = err.response.data.detail;
      else if (err.response?.data) errorMessage = JSON.stringify(err.response.data);
      showToast(errorMessage, "error");
    }
  };

  const filteredData = useMemo(() => {
    if (!searchTerm) return data;
    const lower = searchTerm.toLowerCase();
    return data.filter(a =>
      a.batch_code?.toLowerCase().includes(lower) ||
      a.name?.toLowerCase().includes(lower) ||
      a.category?.toLowerCase().includes(lower)
    );
  }, [data, searchTerm]);

  const kpis: KPICard[] = useMemo(() => {
    const totalBatches = data.length;
    const totalAnimals = data.reduce((acc, a) => acc + (a.quantity || 1), 0);

    if (species === "suinos") {
        const matrizesData = data.filter(a => a.category?.toLowerCase() === 'matriz' || a.category?.toLowerCase() === 'matrizes' || a.category?.toLowerCase() === 'marrã');
        const reprodutoresData = data.filter(a => a.category?.toLowerCase() === 'reprodutor' || a.category?.toLowerCase() === 'reprodutores' || a.category?.toLowerCase() === 'cachaço' || a.category?.toLowerCase() === 'touro');
        const lotesData = data.filter(a => a.category?.toLowerCase().includes('lote') || a.category?.toLowerCase() === 'terminação');

        const matrizesCount = matrizesData.reduce((acc, a) => acc + (a.quantity || 1), 0);
        const reprodutoresCount = reprodutoresData.reduce((acc, a) => acc + (a.quantity || 1), 0);
        const lotesCount = lotesData.length; // Mantém a contagem de lotes em si, não os animais do lote

        return [
            { label: t("livestock.registration.breeders"), value: matrizesCount, icon: "🐷", color: "oklch(0.6 0.22 27)", link: "/home/relatorios/rebanho?species=suinos&category=Matriz" },
            { label: t("livestock.registration.reproducers"), value: reprodutoresCount, icon: "♂️", color: "oklch(0.55 0.16 230)", link: "/home/relatorios/rebanho?species=suinos&category=Reprodutor" },
            { label: t("livestock.registration.finishingBatches"), value: lotesCount, icon: "🐖", color: "oklch(0.78 0.15 85)", link: "/home/relatorios/rebanho?species=suinos&category=Lote" },
            { label: t("livestock.registration.totalSwine"), value: totalAnimals, icon: "📈", color: "oklch(0.55 0.14 145)", link: "/home/relatorios/rebanho?species=suinos" },
        ];
    }

    if (species === "bovinos") {
        return [
            { label: t("livestock.registration.totalCattle"), value: totalAnimals, icon: "🐄", color: "oklch(0.55 0.16 145)", link: "/home/relatorios/rebanho?species=bovinos" },
            { label: t("livestock.registration.batchesAnimals"), value: totalBatches, icon: "✅", color: "oklch(0.60 0.16 150)", link: "/home/relatorios/rebanho?species=bovinos" },
            { label: t("livestock.registration.sick"), value: data.filter(a => a.status === 'sick').length, icon: "⚠️", color: "oklch(0.6 0.22 27)", link: "/home/relatorios/rebanho?species=bovinos&status=sick" },
            { label: t("livestock.registration.quarantine"), value: data.filter(a => a.status === 'quarantine').length, icon: "🕒", color: "oklch(0.78 0.15 75)", link: "/home/relatorios/rebanho?species=bovinos&status=quarantine" },
        ];
    }

    return [
        { label: t("livestock.registration.totalBirds"), value: totalAnimals, icon: "🐔", color: "oklch(0.62 0.14 50)", link: "/home/relatorios/rebanho?species=aves" },
        { label: t("livestock.feed.tabs.lots"), value: totalBatches, icon: "✅", color: "oklch(0.60 0.16 150)", link: "/home/relatorios/rebanho?species=aves" },
        { label: t("livestock.registration.quarantine"), value: data.filter(a => a.status === 'quarantine').length, icon: "🕒", color: "oklch(0.78 0.15 75)", link: "/home/relatorios/rebanho?species=aves&status=quarantine" },
        { label: t("livestock.registration.capacity"), value: data.reduce((acc, a) => acc + (a.capacity || 0), 0).toLocaleString(language), icon: "📊", color: "var(--primary)", link: "/home/relatorios/rebanho?species=aves" },
    ];
  }, [species, data, language, t]);

  const speciesName = {
    suinos: t("sidebar.swine"),
    aves: t("sidebar.birds"),
    bovinos: t("sidebar.beefCattle")
  }[species];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3 }}
      className="view-transition"
    >
      <div className="mb-4">
        <nav className="d-flex align-items-center gap-2 small" style={{ color: "var(--muted-foreground)" }}>
          <Link href="/home" className="text-decoration-none" style={{ color: "var(--muted-foreground)" }}>{t("inventory.formulas.breadcrumbHome")}</Link>
          <ChevronRight size={14} />
          <span className="fw-semibold text-foreground">{speciesName}</span>
          <ChevronRight size={14} />
          <span className="text-muted-foreground">{t("livestock.registration.breadcrumb")}</span>
        </nav>
      </div>

      <div className="mb-5">
        <h1 className="fw-bold mb-1" style={{ fontSize: '2rem', letterSpacing: '-0.03em', color: "var(--foreground)" }}>
          {t("livestock.registration.title", { species: speciesName })}
        </h1>
        <p className="mb-0 text-muted-foreground fw-medium">
          {species === 'suinos'
            ? t("livestock.registration.swineDescription")
            : t("livestock.registration.description")}
        </p>
      </div>

      {loading ? (
        <div className="d-flex justify-content-center p-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">{t("livestock.registration.loading")}</span>
          </div>
        </div>
      ) : (
        <>
          {/* Section: O que você deseja cadastrar? */}
          <div className="mb-5">
            <div className="row g-4">
              {[
                {
                  id: "female" as const,
                  title: species === 'suinos' ? t("livestock.registration.breeders") : t("livestock.registration.females"),
                  desc: t("livestock.registration.femaleDescription"),
                  icon: <div className="reg-card-icon" style={{ background: 'oklch(0.68 0.18 27 / 0.14)' }}><span style={{ fontSize: '1.75rem' }}>{species === 'suinos' ? '🐷' : '🐄'}</span></div>,
                  features: [t("livestock.registration.reproductiveCycle"), t("livestock.registration.birthHistory"), t("livestock.registration.reproductivePerformance")]
                },
                {
                  id: "male" as const,
                  title: species === 'suinos' ? t("livestock.registration.reproducers") : t("livestock.registration.males"),
                  desc: t("livestock.registration.maleDescription"),
                  icon: <div className="reg-card-icon" style={{ background: 'oklch(0.62 0.16 230 / 0.14)' }}><span style={{ fontSize: '1.75rem' }}>♂️</span></div>,
                  features: [t("livestock.registration.coverageControl"), t("livestock.registration.performanceReview"), t("livestock.registration.reproductiveHistory")]
                },
                {
                  id: "batch" as const,
                  title: species === 'suinos' ? t("livestock.registration.finishingBatches") : t("livestock.registration.newBatches"),
                  desc: t("livestock.registration.batchDescription"),
                  icon: <div className="reg-card-icon" style={{ background: 'oklch(0.78 0.15 85 / 0.16)' }}><span style={{ fontSize: '1.75rem' }}>{species === 'suinos' ? '🐖' : '📦'}</span></div>,
                  features: [t("livestock.registration.growthControl"), t("livestock.registration.feedConversion"), t("livestock.registration.batchPerformance")]
                }
              ].map((card, i) => (
                <div key={i} className="col-12 col-md-4">
                  <div className="reg-card">
                    {card.icon}
                    <div className="reg-card-title">{card.title}</div>
                    <p className="text-muted-foreground small mb-0">{card.desc}</p>

                    <ul className="reg-feature-list">
                      {card.features.map((f, j) => (
                        <li key={j} className="reg-feature-item">
                          <CheckCircle2 size={14} className="reg-feature-check" />
                          {f}
                        </li>
                      ))}
                    </ul>

                    <button onClick={() => handleOpenModal(card.id)} className="btn-reg-outline">
                      {t("livestock.registration.register", { item: card.title })}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section: Resumo do Plantel */}
          <div className="mb-5">
            <h3 className="fw-bold mb-1" style={{ fontSize: '1.25rem' }}>{t("livestock.registration.summary")}</h3>
            <p className="text-muted-foreground small mb-4">{t("livestock.registration.summaryDescription", { species: speciesName.toLocaleLowerCase(language) })}</p>

            <div className="row g-4">
              {kpis.map((kpi, idx) => (
                <div key={idx} className="col-12 col-sm-6 col-lg-3">
                  <div className="summary-card">
                    <div className="summary-card-body">
                      <div className="d-flex justify-content-between align-items-start">
                        <div className="summary-icon-wrapper" style={{ background: colorMix(kpi.color, 0.1), color: kpi.color }}>
                          <KPIcon icon={kpi.icon} />
                        </div>
                      </div>
                      <div className="text-muted-foreground small fw-medium mb-1">{kpi.label}</div>
                      <div className="fw-bold text-foreground" style={{ fontSize: '1.75rem' }}>{kpi.value}</div>
                      <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>{t("livestock.registration.active")}</div>
                    </div>
                    <div className="summary-footer">
                      <Link href={kpi.link || "#"} className="summary-link">{t("livestock.registration.view", { item: kpi.label.toLocaleLowerCase(language) })}</Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section: Ações Rápidas */}
          <div className="mb-4">
            <h3 className="fw-bold mb-1" style={{ fontSize: '1.25rem' }}>{t("livestock.registration.quickActions")}</h3>
            <div className="mt-4 row g-3">
              {[
                { title: t("livestock.registration.transferAnimal"), desc: t("livestock.registration.transferDescription"), icon: <Warehouse size={20} />, color: '#ecfdf5', iconColor: '#059669' },
                { title: t("livestock.registration.animalRemoval"), desc: t("livestock.registration.animalRemovalDescription"), icon: <AlertOctagon size={20} />, color: '#fffbeb', iconColor: '#d97706' },
                { title: t("livestock.registration.movementHistory"), desc: t("livestock.registration.movementHistoryDescription"), icon: <Clock size={20} />, color: '#eff6ff', iconColor: '#2563eb' },
                { title: t("livestock.registration.reports"), desc: t("livestock.registration.reportsDescription"), icon: <BarChart3 size={20} />, color: '#f5f3ff', iconColor: '#7c3aed' }
              ].map((action, i) => (
                <div key={i} className="col-12 col-md-6 col-xl-3">
                  <button className="quick-action-btn">
                    <div className="qa-icon-wrapper" style={{ background: action.color, color: action.iconColor }}>
                      {action.icon}
                    </div>
                    <div className="flex-grow-1">
                      <div className="fw-bold small">{action.title}</div>
                      <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>{action.desc}</div>
                    </div>
                    <ChevronRight size={16} className="text-muted-foreground" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Section: Últimas Movimentações */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.1 }}
            className="mb-5"
          >
            <div className="dashboard-card overflow-hidden p-0 shadow-sm" style={{ border: "1px solid var(--border)", borderRadius: "0.75rem", background: "var(--card)" }}>
              {/* Header section with search */}
              <div className="p-4 p-md-5 border-bottom border-border d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-4 bg-muted/10">
                <div>
                  <h3 className="fw-bold mb-1 d-flex align-items-center gap-2" style={{ fontSize: '1.35rem', color: 'var(--foreground)' }}>
                    <Activity size={22} className="text-primary" />
                    {t("livestock.registration.latest")}
                  </h3>
                  <p className="text-muted-foreground small mb-0 fw-medium">{t("livestock.registration.latestDescription")}</p>
                </div>
                <div className="position-relative" style={{ maxWidth: '340px', width: '100%' }}>
                  <Search className="position-absolute text-muted-foreground" size={18} style={{ left: '16px', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    className="form-control shadow-none transition-all focus-ring"
                    placeholder={t("livestock.registration.search")}
                    style={{
                      paddingLeft: '44px',
                      height: '46px',
                      borderRadius: '2rem',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--card)',
                      color: 'var(--foreground)'
                    }}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>

              {/* Data Table */}
              <div className="table-responsive">
                <table className="table table-hover mb-0 align-middle text-nowrap" style={{ minWidth: '800px' }}>
                  <thead>
                    <tr style={{ background: 'var(--muted)', borderBottom: '2px solid var(--border)' }}>
                      <th className="fw-bold text-muted-foreground border-0 py-3 ps-4" style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t("livestock.registration.identifier")}</th>
                      <th className="fw-bold text-muted-foreground border-0 py-3" style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t("livestock.registration.quantity")}</th>
                      <th className="fw-bold text-muted-foreground border-0 py-3" style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t("livestock.registration.category")}</th>
                      <th className="fw-bold text-muted-foreground border-0 py-3" style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t("livestock.registration.referenceDate")}</th>
                      <th className="fw-bold text-muted-foreground border-0 py-3" style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t("inventory.formulas.status")}</th>
                      <th className="fw-bold text-muted-foreground border-0 py-3 text-end pe-4" style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t("livestock.registration.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredData.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-5">
                          <div className="d-flex flex-column align-items-center justify-content-center text-muted-foreground opacity-75">
                            <Search size={48} className="mb-3 opacity-50" strokeWidth={1} />
                            <h5 className="fw-semibold text-foreground mb-1">{t("livestock.registration.empty")}</h5>
                            <p className="small mb-0">{t("livestock.registration.emptyDescription")}</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <AnimatePresence>
                        {filteredData.slice(0, 10).map((row, idx) => (
                          <motion.tr
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2, delay: idx * 0.05 }}
                            key={row.id || idx}
                            style={{ borderBottom: '1px solid var(--border)' }}
                            className="bg-background hover-bg-muted/50 transition-colors"
                          >
                            <td className="py-3 ps-4">
                              <div className="d-flex align-items-center gap-3">
                                <div className="d-flex align-items-center justify-content-center rounded-circle bg-primary/10 text-primary" style={{ width: '40px', height: '40px' }}>
                                  <Tag size={18} />
                                </div>
                                <div>
                                  <div className="fw-bold text-foreground" style={{ fontSize: '0.95rem' }}>{row.batch_code}</div>
                                  <div className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>{row.name || t("livestock.registration.unnamed")}</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3">
                              <div className="fw-bold text-foreground bg-secondary/10 text-secondary d-inline-block text-center rounded-pill px-2 py-1" style={{ fontSize: '0.85rem', minWidth: '32px' }}>
                                {row.quantity || 1}
                              </div>
                            </td>
                            <td className="py-3">
                              <div className="d-flex flex-column">
                                <span className="fw-semibold text-foreground mb-1" style={{ fontSize: '0.9rem' }}>{row.category || 'N/A'}</span>
                                <span className="text-muted-foreground" style={{ fontSize: '0.75rem' }}>{row.breed_name || t("livestock.registration.noBreed")}</span>
                              </div>
                            </td>
                            <td className="py-3 text-muted-foreground fw-medium" style={{ fontSize: '0.9rem' }}>
                              {row.entry_date ? new Date(row.entry_date).toLocaleDateString(language) : '-'}
                            </td>
                            <td className="py-3">
                              <span className={`badge rounded-pill px-3 py-2 fw-semibold d-inline-flex align-items-center gap-1 ${row.status === 'active' ? 'bg-success/15 text-success border border-success/20' : 'bg-muted text-muted-foreground border border-border'}`}>
                                <div className={`rounded-circle ${row.status === 'active' ? 'bg-success' : 'bg-muted-foreground'}`} style={{ width: '6px', height: '6px' }}></div>
                                {row.status === 'active' ? t("livestock.registration.activeStatus") : row.status}
                              </span>
                            </td>
                            <td className="py-3 text-end pe-4">
                              <button
                                className="btn btn-sm btn-light me-2 rounded-circle p-2 text-muted-foreground hover-text-primary hover-bg-primary/10 transition-colors border-0"
                                onClick={() => openTechnicalSheet(row)}
                                title={t("livestock.registration.technicalSheet")}
                                style={{ width: '36px', height: '36px' }}
                              >
                                <Eye size={16} />
                              </button>
                              <button
                                className="btn btn-sm btn-light me-2 rounded-circle p-2 text-muted-foreground hover-text-primary hover-bg-primary/10 transition-colors border-0"
                                onClick={() => router.push(`/home/seguimento/suinos/animal/${row.id}`)}
                                title={t("livestock.registration.details")}
                                style={{ width: '36px', height: '36px' }}
                              >
                                <Search size={16} />
                              </button>
                              <button
                                className="btn btn-sm btn-light me-2 rounded-circle p-2 text-muted-foreground hover-text-primary hover-bg-primary/10 transition-colors border-0"
                                onClick={() => handleEditAnimal(row)}
                                title={t("livestock.registration.edit")}
                                style={{ width: '36px', height: '36px' }}
                              >
                                <Edit2 size={16} />
                              </button>
                              <button
                                className="btn btn-sm btn-light rounded-circle p-2 text-muted-foreground hover-text-danger hover-bg-danger/10 transition-colors border-0"
                                onClick={() => handleDeleteAnimal(row.id)}
                                title={t("livestock.registration.remove")}
                                style={{ width: '36px', height: '36px' }}
                              >
                                <Trash2 size={16} />
                              </button>
                            </td>
                          </motion.tr>
                        ))}
                      </AnimatePresence>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        </>
      )}
      <AnimalFormModal
        isOpen={isModalOpen}
        farms={farms}
        onClose={() => setIsModalOpen(false)}
        type={species}
        onSave={handleSaveAnimals}
        initialData={modalInitialData}
      />
      <EditAnimalModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        type={species}
        onSave={handleSaveEdit}
        animal={editingAnimal}
      />

      {/* Ficha Técnica — sempre rendered mas apenas um isOpen=true */}
      <AnimalTechnicalSheetModal
        isOpen={selectedSheetType === "matriz" || selectedSheetType === "reprodutor"}
        onClose={closeTechnicalSheet}
        animalId={selectedSheetId || ""}
      />
      <BatchTechnicalSheetModal
        isOpen={selectedSheetType === "batch"}
        onClose={closeTechnicalSheet}
        batchId={selectedSheetId || ""}
      />
    </motion.div>
  );
}
