"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import { Calendar, DollarSign, Ruler, Clock, Edit3, Trash2, Sprout, Warehouse, Target, CheckCircle2, ArrowRight, Plus, ClipboardList } from "lucide-react";
import { cropService } from "@/services/cropService";
import apiClient from "@/services/api";
import { useOrganizationAccess } from "@/components/auth/OrganizationAccessContext";
import type { Plantation, PlantationDashboard, PlantationStatus } from "@/types";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer, Legend } from "recharts";
import { useOrganizationLocale, type TranslationKey } from "@/lib/locale";
import { useToast } from "@/components/ui/Toast";
import { dairyOutboxScope } from "@/services/dairyOutboxScope";
import { registerOrQueue } from "@/services/registrationOutbox";

type PlantationDetail = Plantation & PlantationDashboard;
type PlantingOperation = {
  id: string;
  planting_date?: string | null;
  item_name?: string | null;
  quantity?: string | number | null;
  unit?: string | null;
  total_price?: string | null;
  operator?: string | null;
};
type ApplicationOperation = {
  equipments?: { total_price?: string | number | null }[];
  id: string;
  application_date?: string | null;
  item_name?: string | null;
  pesticide_type_display?: string | null;
  quantity?: string | number | null;
  unit?: string | null;
  total_price?: string | null;
  operator?: string | null;
};
type IrrigationOperation = {
  id: string;
  date?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  irrigation_system_display?: string | null;
  pump_name?: string | null;
  operating_days?: number | null;
  hours_per_day?: string | number | null;
  hours?: string | number | null;
  flow_rate_l_per_h?: string | number | null;
  liters_used?: string | number | null;
  energy_kwh?: string | number | null;
  energy_cost?: string | null;
};
type IrrigationPump = {
  id: string;
  name: string;
  power_cv: string | number;
  power_kw: string | number;
  flow_rate_l_per_h: string | number;
};
type LandPreparationOperation = {
  id: string;
  date?: string | null;
  operation_type_display?: string | null;
  hours_worked?: string | number | null;
  total_price?: string | number | null;
  total_amount?: string | number | null;
};
type LaborOperation = {
  id: string;
  activity_date?: string | null;
  activity_type_display?: string | null;
  worker?: { name?: string | null } | null;
  worker_name?: string | null;
  daily_quantity?: string | number | null;
  daily_rate?: string | number | null;
  total_amount?: string | number | null;
};
type HarvestOperation = {
  id: string;
  yield_kg?: string | number | null;
  revenue_amount?: string | number | null;
  packing_cost?: string | number | null;
};
type CropSaleRecord = { quantity: string | number; unit: string; total_amount: string | number };
type AgronomistRecommendationProduct = {
  item_name?: string | null;
  dose_per_ha?: string | number | null;
  dose_unit?: string | null;
  total_quantity?: string | number | null;
  total_unit?: string | null;
};
type AgronomistRecommendation = {
  id: string;
  title: string;
  objective?: string | null;
  suggested_application_date?: string | null;
  priority: "low" | "medium" | "high";
  priority_display?: string | null;
  status: "pending" | "in_progress" | "completed";
  status_display?: string | null;
  products?: AgronomistRecommendationProduct[];
};
type SectorStructureCost = { id: string; total_value?: string | number | null };
type InventoryItem = {
  id: string;
  nome: string;
  categoria?: string;
  categorias?: string[];
  categoria_display?: string;
  especie_animal: string;
  unidade_medida: string;
  estoque_atual: string;
};
type ApplicationLine = {
  item: string;
  lot: string;
  pesticide_type?: string;
  quantity: string;
  unit: string;
  unit_price: string;
  total_price: string;
};

/** Status tone (text + soft surface) from the system tokens; the label always goes with the color. */
const statusColors: Record<PlantationStatus, string> = {
  planned: "var(--muted-foreground)",
  planting: "var(--warning-foreground, oklch(0.5 0.12 75))",
  growing: "var(--primary)",
  management: "var(--primary)",
  harvesting: "var(--primary)",
  finished: "var(--success, var(--primary))",
  cancelled: "var(--destructive)",
};

const statusOptions: PlantationStatus[] = ["planned", "planting", "growing", "management", "harvesting", "finished", "cancelled"];

const recommendationStatusVariant = (status: AgronomistRecommendation["status"]) => {
  if (status === "completed") return { background: "#dcfce7", color: "#166534", border: "1px solid #86efac" };
  if (status === "in_progress") return { background: "#dbeafe", color: "#1d4ed8", border: "1px solid #93c5fd" };
  return { background: "#fef3c7", color: "#92400e", border: "1px solid #fcd34d" };
};

const emptyAdubacaoLine: ApplicationLine = { item: "", lot: "", quantity: "", unit: "", unit_price: "", total_price: "" };
const emptyPlantioLine: ApplicationLine = { item: "", lot: "", quantity: "", unit: "", unit_price: "", total_price: "" };
const emptyFertirrigacaoLine: ApplicationLine = { item: "", lot: "", quantity: "", unit: "", unit_price: "", total_price: "" };
const emptyDefensivoLine: ApplicationLine = {
  item: "",
  lot: "",
  pesticide_type: "insecticide",
  quantity: "",
  unit: "",
  unit_price: "",
  total_price: "",
};

const unitOptions = [
  { value: "kg", label: "kg" },
  { value: "g", label: "g" },
  { value: "l", label: "L" },
  { value: "ml", label: "mL" },
  { value: "saco", label: "sc" },
  { value: "tonelada", label: "t" },
  { value: "unidade", label: "un" },
];





const numericValue = (value: string | number | null | undefined) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined) return 0;
  const trimmed = String(value).trim();
  if (!trimmed) return 0;

  const hasComma = trimmed.includes(",");
  const hasDot = trimmed.includes(".");
  const normalized = hasComma
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : hasDot && /^\d{1,3}(\.\d{3}){2,}$/.test(trimmed)
      ? trimmed.replace(/\./g, "")
      : trimmed;
  const parsed = Number.parseFloat(normalized.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const cvToKw = (cv: string | number) => {
  const value = numericValue(cv);
  return value ? value * 0.7355 : 0;
};

const calculateInclusiveDays = (startDate: string, endDate: string) => {
  if (!startDate) return 1;
  const start = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${(endDate || startDate)}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.max(Math.floor((end.getTime() - start.getTime()) / 86400000) + 1, 1);
};

const calculateLineTotal = (quantity: string, unitPrice: string) => {
  const q = numericValue(quantity);
  const p = numericValue(unitPrice);
  return q && p ? (q * p).toFixed(2) : "";
};

const monetaryValue = (value: string | number | null | undefined) =>
  numericValue(value).toFixed(2);

const stringifyApiError = (value: unknown): string => {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(stringifyApiError).filter(Boolean).join("; ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, entry]) => {
        const message = stringifyApiError(entry);
        return message ? `${key}: ${message}` : "";
      })
      .filter(Boolean)
      .join("; ");
  }
  return String(value);
};

const getErrorMessage = (error: unknown, t: (key: TranslationKey) => string) => {
  if (typeof error === "object" && error && "response" in error) {
    const response = (error as { response?: { data?: unknown } }).response;
    const apiMessage = stringifyApiError(response?.data);
    if (apiMessage) return apiMessage;
  }
  if (error instanceof Error && error.message) return error.message;
  return t("plantations.operation.errorSave");
};

const shortcutStages = {
  preparo: { image: "/images/crops/mechanized-services-wide.png", color: "oklch(0.7 0.18 85)" },
  plantio: { image: "/images/crops/seeds-seedlings-wide.png", color: "oklch(0.66 0.16 70)" },
  adubacao: { image: "/images/crops/base-fertilization-wide.png", color: "oklch(0.62 0.17 145)" },
  fertirrigacao: { image: "/images/crops/fertigation-wide.png", color: "oklch(0.6 0.16 220)" },
  foliarDefensivos: { image: "/images/crops/foliar-defensives-wide.png", color: "oklch(0.58 0.16 145)" },
  defensivos: { image: "/images/crops/pesticides.png", color: "oklch(0.65 0.18 290)" },
  irrigacao: { image: "/images/crops/irrigation-wide.png", color: "oklch(0.62 0.17 190)" },
  agronomo: { image: "/images/crops/agronomist-wide.png", color: "oklch(0.54 0.14 145)" },
  maoObra: { image: "/images/crops/labor-wide.png", color: "oklch(0.54 0.14 145)" },
  relatorio: { image: "/images/crops/reports-wide.png", color: "oklch(0.58 0.16 145)" },
  colheita: { image: "/images/crops/harvest-wide.png", color: "oklch(0.66 0.16 82)" },
};

const cultureVisuals: Record<string, { image: string; color: string }> = {
  milho: { image: "/images/crops/cultures/corn.png", color: "oklch(0.7 0.17 86)" },
  soja: { image: "/images/crops/cultures/soybean.png", color: "oklch(0.56 0.16 145)" },
  feijao: { image: "/images/crops/cultures/bean.png", color: "oklch(0.58 0.13 65)" },
  sorgo: { image: "/images/crops/cultures/sorghum.png", color: "oklch(0.58 0.15 38)" },
  milheto: { image: "/images/crops/cultures/millet.png", color: "oklch(0.6 0.14 112)" },
  melancia: { image: "/images/crops/cultures/watermelon.png", color: "oklch(0.58 0.16 145)" },
};

const normalizeCultureName = (value: string) =>
  value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const cultureVisualKeywords = [
  { keys: ["milho", "corn"], visual: cultureVisuals.milho },
  { keys: ["soja", "soybean"], visual: cultureVisuals.soja },
  { keys: ["feijao", "feijão", "bean"], visual: cultureVisuals.feijao },
  { keys: ["sorgo", "sorghum"], visual: cultureVisuals.sorgo },
  { keys: ["milheto", "millet"], visual: cultureVisuals.milheto },
  { keys: ["melancia", "watermelon"], visual: cultureVisuals.melancia },
];

const getCultureVisual = (cropName?: string, plantationName?: string) => {
  const normalized = normalizeCultureName(`${cropName || ""} ${plantationName || ""}`);
  const matched = cultureVisualKeywords.find((item) =>
    item.keys.some((keyword) => normalized.includes(normalizeCultureName(keyword)))
  );
  return matched?.visual || { image: "/images/crops/seed.png", color: "oklch(0.58 0.16 145)" };
};

function MetricCard({ icon, label, value, variant = "info" }: { icon: React.ReactNode; label: string; value: string; variant?: "info" | "success" | "warning" | "danger" }) {
  return (
    <div className="dashboard-card p-4 h-100">
      <div className="d-flex align-items-center gap-3">
        <div
          className={`rounded-xl d-flex align-items-center justify-content-center flex-shrink-0 bg-${variant}-subtle text-${variant}`}
          style={{
            width: 44,
            height: 44,
          }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-muted-foreground small fw-bold text-uppercase mb-1" style={{ letterSpacing: "0.02em", fontSize: "0.65rem" }}>{label}</div>
          <div className="fw-black text-foreground" style={{ fontSize: "1.25rem" }}>{value}</div>
        </div>
      </div>
    </div>
  );
}

function ShortcutCard({
  number,
  image,
  label,
  desc,
  onClick,
  featuredImage = false,
}: {
  number: number;
  image: string;
  label: string;
  desc: string;
  onClick: () => void;
  featuredImage?: boolean;
}) {
  return (
    <button
      type="button"
      className="dashboard-card p-0 w-100 h-100 text-start border-0 overflow-hidden"
      onClick={onClick}
      style={{ cursor: "pointer", borderRadius: 12, minHeight: featuredImage ? 256 : 214 }}
    >
      <div className="d-flex flex-column h-100">
        <div
          className="position-relative d-flex align-items-center justify-content-center w-100"
          style={{
            height: featuredImage ? 152 : 104,
            background: featuredImage
              ? "oklch(0.18 0.04 150)"
              : "linear-gradient(180deg, var(--bs-body-bg) 0%, color-mix(in srgb, var(--bs-body-bg), var(--primary) 4%) 100%)",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <Image
            src={image}
            alt=""
            fill
            sizes="(max-width: 768px) 100vw, 25vw"
            priority={featuredImage}
            style={{
              objectFit: featuredImage ? "cover" : "contain",
              padding: featuredImage ? 0 : 4,
            }}
          />
          {featuredImage && (
            <div
              className="position-absolute top-0 start-0 w-100 h-100"
              style={{
                background: "linear-gradient(180deg, transparent 45%, rgba(0, 0, 0, 0.3) 100%)",
              }}
            />
          )}
        </div>
        <div className="d-flex flex-column flex-grow-1 p-2">
          <div className="min-w-0 flex-grow-1">
            <div className="fw-black text-foreground mb-1" style={{ fontSize: "0.9rem" }}>{number}. {label}</div>
            <div className="text-muted-foreground" style={{ fontSize: "0.76rem", lineHeight: 1.3 }}>{desc}</div>
          </div>
          <div className="d-flex align-items-center justify-content-end mt-2">
            <span
              className="d-inline-flex align-items-center justify-content-center flex-shrink-0 bg-body text-primary"
              style={{
                width: 32,
                height: 32,
                borderRadius: 999,
                border: "1px solid var(--border)",
              }}
            >
              <ArrowRight size={17} />
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

export default function PlantacaoDetailPage() {
  const { language, t, organizationId } = useOrganizationLocale();
  const { showToast } = useToast();
const pesticideTypeOptions = [
  { value: "insecticide", label: t("plantations.pesticide.insecticide") },
  { value: "herbicide", label: t("plantations.pesticide.herbicide") },
  { value: "fungicide", label: t("plantations.pesticide.fungicide") },
  { value: "adjuvant", label: t("plantations.pesticide.adjuvant") },
  { value: "acaricide", label: t("plantations.pesticide.acaricide") },
  { value: "bactericide", label: t("plantations.pesticide.bactericide") },
  { value: "other", label: t("reproduction.other") },
];
const irrigationSystemOptions = [
  { value: "center_pivot", label: t("plantations.irrigation.centerPivot") },
  { value: "drip", label: t("plantations.irrigation.drip") },
  { value: "sprinkler", label: t("plantations.irrigation.sprinkler") },
  { value: "micro_sprinkler", label: t("plantations.irrigation.microSprinkler") },
  { value: "hose", label: t("plantations.irrigation.hose") },
  { value: "other", label: t("reproduction.other") },
];
  const access = useOrganizationAccess();
  const financial = !!access?.can_view_financial;
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [plantation, setPlantation] = useState<PlantationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "", crop_name: "", variety: "", planted_area_ha: "",
    planting_date: "", expected_harvest_date: "", actual_harvest_date: "",
    status: "planned" as PlantationStatus, population: "", spacing: "",
    estimated_revenue: "", estimated_production_kg: "", estimated_bags: "",
  });
  const [saving, setSaving] = useState(false);

  const [plantings, setPlantings] = useState<PlantingOperation[]>([]);
  const [showPlantio, setShowPlantio] = useState(false);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [plantioForm, setPlantioForm] = useState({
    planting_date: "", operator: "", notes: "",
  });
  const [plantioLines, setPlantioLines] = useState<ApplicationLine[]>([{ ...emptyPlantioLine }]);
  const [savingPlantio, setSavingPlantio] = useState(false);

  const [fertilizations, setFertilizations] = useState<ApplicationOperation[]>([]);
  const [showAdubacao, setShowAdubacao] = useState(false);
  const [adubacaoForm, setAdubacaoForm] = useState({ application_date: "", operator: "", notes: "" });
  const [adubacaoLines, setAdubacaoLines] = useState<ApplicationLine[]>([{ ...emptyAdubacaoLine }]);
  const [savingAdubacao, setSavingAdubacao] = useState(false);

  const [fertigations, setFertigations] = useState<ApplicationOperation[]>([]);
  const [showFertirrigacao, setShowFertirrigacao] = useState(false);
  const [fertirrigacaoForm, setFertirrigacaoForm] = useState({ application_date: "", operator: "", notes: "" });
  const [fertirrigacaoLines, setFertirrigacaoLines] = useState<ApplicationLine[]>([{ ...emptyFertirrigacaoLine }]);
  const [savingFertirrigacao, setSavingFertirrigacao] = useState(false);

  const [pesticides, setPesticides] = useState<ApplicationOperation[]>([]);
  const [showDefensivo, setShowDefensivo] = useState(false);
  const [defensivoForm, setDefensivoForm] = useState({ application_date: "", operator: "", notes: "" });
  const [defensivoLines, setDefensivoLines] = useState<ApplicationLine[]>([{ ...emptyDefensivoLine }]);
  const [defensivoEquipments, setDefensivoEquipments] = useState<{ equipment: string; quantity: string; unit_price: string; total_price: string }[]>(
    [{ equipment: "", quantity: "", unit_price: "", total_price: "" }]
  );
  const [savingDefensivo, setSavingDefensivo] = useState(false);

  const [irrigations, setIrrigations] = useState<IrrigationOperation[]>([]);
  const [showIrrigacao, setShowIrrigacao] = useState(false);
  const [showPumpModal, setShowPumpModal] = useState(false);
  const [irrigationPumps, setIrrigationPumps] = useState<IrrigationPump[]>([]);
  const [irrigacaoForm, setIrrigacaoForm] = useState({
    start_date: "", end_date: "", irrigation_system: "",
    pump_equipment: "", hours_per_day: "", kwh_value: "", operator: "",
  });
  const [savingIrrigacao, setSavingIrrigacao] = useState(false);
  const [pumpForm, setPumpForm] = useState({ name: "", power_cv: "", flow_rate_l_per_h: "" });
  const [savingPump, setSavingPump] = useState(false);

  const [landPreparations, setLandPreparations] = useState<LandPreparationOperation[]>([]);
  const [laborRecords, setLaborRecords] = useState<LaborOperation[]>([]);
  const [harvests, setHarvests] = useState<HarvestOperation[]>([]);
  const [sectorStructureItems, setSectorStructureItems] = useState<SectorStructureCost[]>([]);
  const [cropSales, setCropSales] = useState<CropSaleRecord[]>([]);
  const [agronomistRecommendations, setAgronomistRecommendations] = useState<AgronomistRecommendation[]>([]);
  const [completingRecommendationId, setCompletingRecommendationId] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        setLoading(true);
        const [detailRes, dashboardRes] = await Promise.all([
          cropService.get(id),
          cropService.dashboard(id),
        ]);
        const merged = { ...detailRes.data, ...dashboardRes.data };
        setPlantation(merged);
        setEditForm({
          name: merged.name || "",
          crop_name: merged.crop_name || "",
          variety: merged.variety || "",
          planted_area_ha: merged.planted_area_ha || "",
          planting_date: merged.planting_date || "",
          expected_harvest_date: merged.expected_harvest_date || "",
          actual_harvest_date: merged.actual_harvest_date || "",
          status: merged.status || "planned",
          population: merged.population || "",
          spacing: merged.spacing || "",
          estimated_revenue: merged.estimated_revenue || "",
          estimated_production_kg: merged.estimated_production_kg || "",
          estimated_bags: merged.estimated_bags || "",
        });
        const [plantingsRes, fertsRes, fertigsRes, pestsRes, irrigsRes, itemsRes, pumpsRes, landPrepRes, laborRes, harvestRes, recommendationRes, structureRes, salesRes] = await Promise.all([
          cropService.listPlantings({ plantation: id }).catch(() => ({ data: { results: [] } })),
          cropService.listFertilizations({ plantation: id }).catch(() => ({ data: { results: [] } })),
          cropService.listFertigations({ plantation: id }).catch(() => ({ data: { results: [] } })),
          cropService.listPesticideApplications({ plantation: id }).catch(() => ({ data: { results: [] } })),
          cropService.listIrrigations({ plantation: id }).catch(() => ({ data: { results: [] } })),
          apiClient.get("/inventory/items/all_items/").catch(() => ({ data: [] })),
          cropService.listIrrigationPumps().catch(() => ({ data: { results: [] } })),
          cropService.listLandPreparations({ plantation: id }).catch(() => ({ data: { results: [] } })),
          cropService.listLaborRecords({ plantation: id }).catch(() => ({ data: { results: [] } })),
          cropService.listHarvests({ planting_cycle: id }).catch(() => ({ data: { results: [] } })),
          cropService.listAgronomistRecommendations({ plantation: id }).catch(() => ({ data: { results: [] } })),
          cropService.listSectorStructureItems(id).catch(() => ({ data: { results: [] } })),
          cropService.listSales({ planting_cycle: id }).catch(() => ({ data: { results: [] } })),
        ]);
        setPlantings(Array.isArray(plantingsRes.data?.results) ? plantingsRes.data.results : []);
        setFertilizations(Array.isArray(fertsRes.data?.results) ? fertsRes.data.results : []);
        setFertigations(Array.isArray(fertigsRes.data?.results) ? fertigsRes.data.results : []);
        setPesticides(Array.isArray(pestsRes.data?.results) ? pestsRes.data.results : []);
        setIrrigations(Array.isArray(irrigsRes.data?.results) ? irrigsRes.data.results : []);
        setInventoryItems(Array.isArray(itemsRes.data) ? itemsRes.data : []);
        setIrrigationPumps(Array.isArray(pumpsRes.data?.results) ? pumpsRes.data.results : []);
        setLandPreparations(Array.isArray(landPrepRes.data?.results) ? landPrepRes.data.results : []);
        setLaborRecords(Array.isArray(laborRes.data?.results) ? laborRes.data.results : []);
        setHarvests(Array.isArray(harvestRes.data?.results) ? harvestRes.data.results : []);
        setAgronomistRecommendations(Array.isArray(recommendationRes.data?.results) ? recommendationRes.data.results : []);
        setSectorStructureItems(Array.isArray(structureRes.data?.results) ? structureRes.data.results : []);
        setCropSales(Array.isArray(salesRes.data?.results) ? salesRes.data.results : Array.isArray(salesRes.data) ? salesRes.data : []);
      } catch { console.error("Failed to load plantation"); }
      finally { setLoading(false); }
    })();
  }, [id]);

  useEffect(() => {
    if (!showPlantio && !showAdubacao && !showFertirrigacao && !showDefensivo) return;
    let active = true;

    apiClient.get("/inventory/items/all_items/")
      .then((itemsRes) => {
        if (!active) return;
        setInventoryItems(Array.isArray(itemsRes.data) ? itemsRes.data : []);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [showAdubacao, showDefensivo, showFertirrigacao, showPlantio]);

  const handleDelete = async () => {
    if (!plantation || !confirm(t("plantations.detail.deleteConfirm"))) return;
    try {
      await cropService.delete(plantation.id);
      router.push("/home/plantacoes");
    } catch { console.error("Failed to delete"); }
  };

  const handleSaveEdit = async () => {
    if (!plantation) return;
    try {
      setSaving(true);
      await cropService.update(plantation.id, {
        name: editForm.name,
        crop_name: editForm.crop_name,
        variety: editForm.variety,
        planted_area_ha: editForm.planted_area_ha ? Number(editForm.planted_area_ha) : null,
        planting_date: editForm.planting_date,
        expected_harvest_date: editForm.expected_harvest_date || null,
        actual_harvest_date: editForm.actual_harvest_date || null,
        status: editForm.status,
        population: editForm.population ? Number(editForm.population) : null,
        spacing: editForm.spacing || null,
        estimated_revenue: editForm.estimated_revenue ? Number(editForm.estimated_revenue) : null,
        estimated_production_kg: editForm.estimated_production_kg ? Number(editForm.estimated_production_kg) : null,
        estimated_bags: editForm.estimated_bags ? Number(editForm.estimated_bags) : null,
      });
      setShowEdit(false);
      const [detailRes2, dashRes2] = await Promise.all([
        cropService.get(id!),
        cropService.dashboard(id!),
      ]);
      const merged2 = { ...detailRes2.data, ...dashRes2.data };
      setPlantation(merged2);
      setEditForm((prev) => ({
        ...prev,
        estimated_revenue: merged2.estimated_revenue || "",
        estimated_production_kg: merged2.estimated_production_kg || "",
        estimated_bags: merged2.estimated_bags || "",
      }));
    } catch { console.error("Failed to update"); }
    finally { setSaving(false); }
  };

  /** Refreshes investment_total from the backend dashboard after any operation */
  const refreshDashboard = async () => {
    if (!id) return;
    try {
      const { data: dashRes } = await cropService.dashboard(id);
      setPlantation((prev) => prev ? { ...prev, ...dashRes } : null);
    } catch { /* silent */ }
  };

  const handleCompleteRecommendation = async (recommendationId: string) => {
    try {
      setCompletingRecommendationId(recommendationId);
      const response = await apiClient.patch(`/crops/agronomist-recommendations/${recommendationId}/`, { status: "completed" });
      const updated = response.data as AgronomistRecommendation;
      setAgronomistRecommendations((prev) => prev.map((rec) => rec.id === recommendationId ? updated : rec));
    } catch {
      console.error("Failed to complete agronomist recommendation");
    } finally {
      setCompletingRecommendationId(null);
    }
  };

  const getStockLot = async (itemId: string) => {
    const { data: lots } = await apiClient.get<{ id: string; custo_unitario?: string | null; custo_unitário?: string | null; quantidade_atual: string }[]>(`/inventory/items/${itemId}/lots/`);
    const availableLots = lots.filter((l) => numericValue(l.quantidade_atual) > 0);
    const lotCost = (lot: { custo_unitario?: string | null; custo_unitário?: string | null }) => lot.custo_unitario ?? lot.custo_unitário;
    const activeLot = availableLots.find((l) => numericValue(lotCost(l)) > 0) || availableLots[0];
    return {
      lot: activeLot?.id || "",
      unitPrice: activeLot ? String(numericValue(lotCost(activeLot))) : "",
    };
  };

  const updateApplicationLine = (
    lines: ApplicationLine[],
    index: number,
    patch: Partial<ApplicationLine>,
  ) => lines.map((line, lineIndex) => {
    if (lineIndex !== index) return line;
    const next = { ...line, ...patch };
    if ("quantity" in patch || "unit_price" in patch || "unit" in patch || "item" in patch) {
      const q = numericValue(next.quantity);
      const p = numericValue(next.unit_price);
      let multiplier = 1;

      const item = inventoryItems.find((i) => i.id === next.item);
      if (item) {
        const invUnit = (item.unidade_medida || "").toLowerCase();
        const selUnit = (next.unit || "").toLowerCase();
        if (invUnit === "l" && selUnit === "ml") multiplier = 0.001;
        else if (invUnit === "ml" && selUnit === "l") multiplier = 1000;
        else if (invUnit === "kg" && selUnit === "g") multiplier = 0.001;
        else if (invUnit === "g" && selUnit === "kg") multiplier = 1000;
        else if (invUnit === "tonelada" && selUnit === "kg") multiplier = 0.001;
        else if (invUnit === "kg" && selUnit === "tonelada") multiplier = 1000;
      }

      next.total_price = (q && p) ? (q * p * multiplier).toFixed(2) : "";
    }
    return next;
  });

  const handleAdubacaoLineItemChange = async (index: number, itemId: string) => {
    const selectedItem = inventoryItems.find((i) => i.id === itemId);
    if (!selectedItem) {
      setAdubacaoLines((prev) => updateApplicationLine(prev, index, { item: "", lot: "", unit: "", unit_price: "", total_price: "" }));
      return;
    }
    const newUnit = selectedItem.unidade_medida || "";
    try {
      const { lot, unitPrice } = await getStockLot(itemId);
      setAdubacaoLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot, unit: newUnit, unit_price: unitPrice }));
    } catch {
      setAdubacaoLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot: "", unit: newUnit }));
    }
  };

  const handleCreateAdubacao = async () => {
    const validLines = adubacaoLines.filter((line) => line.item && line.quantity);
    if (!plantation || validLines.length === 0) return;
    try {
      setSavingAdubacao(true);
      await Promise.all(validLines.map((line) => cropService.createFertilization({
        plantation: plantation.id,
        item: line.item,
        lot: line.lot || null,
        quantity: line.quantity,
        unit: line.unit,
        unit_price: line.unit_price || null,
        total_price: line.total_price || calculateLineTotal(line.quantity, line.unit_price) || "0",
        application_date: adubacaoForm.application_date,
        operator: adubacaoForm.operator,
        notes: adubacaoForm.notes,
      })));
      setShowAdubacao(false);
      setAdubacaoForm({ application_date: "", operator: "", notes: "" });
      setAdubacaoLines([{ ...emptyAdubacaoLine }]);
      const { data: r } = await cropService.listFertilizations({ plantation: plantation.id });
      setFertilizations(Array.isArray(r?.results) ? r.results : []);
      await refreshDashboard();
    } catch { console.error("Failed to create fertilization"); }
    finally { setSavingAdubacao(false); }
  };

  const handleFertirrigacaoLineItemChange = async (index: number, itemId: string) => {
    const selectedItem = inventoryItems.find((i) => i.id === itemId);
    if (!selectedItem) {
      setFertirrigacaoLines((prev) => updateApplicationLine(prev, index, { item: "", lot: "", unit: "", unit_price: "", total_price: "" }));
      return;
    }
    const newUnit = selectedItem.unidade_medida || "";
    try {
      const { lot, unitPrice } = await getStockLot(itemId);
      setFertirrigacaoLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot, unit: newUnit, unit_price: unitPrice }));
    } catch {
      setFertirrigacaoLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot: "", unit: newUnit }));
    }
  };

  const handleCreateFertirrigacao = async () => {
    const validLines = fertirrigacaoLines.filter((line) => line.item && line.quantity);
    if (!plantation || validLines.length === 0) return;
    try {
      setSavingFertirrigacao(true);
      await cropService.bulkCreateFertigations({
        fertigations: validLines.map((line) => ({
        plantation: plantation.id,
        item: line.item,
        lot: line.lot || null,
        quantity: line.quantity,
        unit: line.unit,
        unit_price: line.unit_price || null,
        total_price: monetaryValue(line.total_price || calculateLineTotal(line.quantity, line.unit_price)),
        application_date: fertirrigacaoForm.application_date,
        operator: fertirrigacaoForm.operator,
        notes: fertirrigacaoForm.notes,
        })),
      });
      setShowFertirrigacao(false);
      setFertirrigacaoForm({ application_date: "", operator: "", notes: "" });
      setFertirrigacaoLines([{ ...emptyFertirrigacaoLine }]);
      const { data: r } = await cropService.listFertigations({ plantation: plantation.id });
      setFertigations(Array.isArray(r?.results) ? r.results : []);
      await refreshDashboard();
    } catch (error) {
      console.error("Failed to create fertigation", error);
      alert(getErrorMessage(error, t));
    }
    finally { setSavingFertirrigacao(false); }
  };

  const handleDefensivoLineItemChange = async (index: number, itemId: string) => {
    const selectedItem = inventoryItems.find((i) => i.id === itemId);
    if (!selectedItem) {
      setDefensivoLines((prev) => updateApplicationLine(prev, index, { item: "", lot: "", unit: "", unit_price: "", total_price: "" }));
      return;
    }
    const newUnit = selectedItem.unidade_medida || "";
    try {
      const { lot, unitPrice } = await getStockLot(itemId);
      setDefensivoLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot, unit: newUnit, unit_price: unitPrice }));
    } catch {
      setDefensivoLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot: "", unit: newUnit }));
    }
  };

  const handleCreateDefensivo = async () => {
    const validLines = defensivoLines.filter((line) => line.item && line.quantity);
    if (!plantation || validLines.length === 0) return;
    const validEquipments = defensivoEquipments.filter((eq) => eq.equipment.trim());
    try {
      setSavingDefensivo(true);
      await cropService.bulkCreatePesticideApplications({
        applications: validLines.map((line) => ({
          plantation: plantation.id,
          item: line.item,
          lot: line.lot || null,
          pesticide_type: line.pesticide_type || "other",
          quantity: line.quantity,
          unit: line.unit,
          unit_price: line.unit_price || null,
          total_price: line.total_price || calculateLineTotal(line.quantity, line.unit_price) || "0",
          application_date: defensivoForm.application_date,
          operator: defensivoForm.operator,
          notes: defensivoForm.notes,
          equipments: validEquipments.map((eq) => ({
            equipment: eq.equipment.trim(),
            quantity: eq.quantity ? numericValue(eq.quantity) : null,
            unit_price: eq.unit_price ? numericValue(eq.unit_price) : null,
            total_price: eq.total_price ? numericValue(eq.total_price) : null,
          })),
        })),
      });
      setShowDefensivo(false);
      setDefensivoForm({ application_date: "", operator: "", notes: "" });
      setDefensivoLines([{ ...emptyDefensivoLine }]);
      setDefensivoEquipments([{ equipment: "", quantity: "", unit_price: "", total_price: "" }]);
      const { data: r } = await cropService.listPesticideApplications({ plantation: plantation.id });
      setPesticides(Array.isArray(r?.results) ? r.results : []);
      await refreshDashboard();
    } catch (error) {
      console.error("Failed to create pesticide application", error);
      alert(getErrorMessage(error, t));
    }
    finally { setSavingDefensivo(false); }
  };

  const selectedIrrigationPump = irrigationPumps.find((pump) => pump.id === irrigacaoForm.pump_equipment);
  const irrigationDays = calculateInclusiveDays(irrigacaoForm.start_date, irrigacaoForm.end_date);
  const irrigationHoursTotal = numericValue(irrigacaoForm.hours_per_day) * irrigationDays;
  const irrigationEnergyKwh = numericValue(selectedIrrigationPump?.power_kw) * irrigationHoursTotal;
  const irrigationEnergyCost = irrigationEnergyKwh * numericValue(irrigacaoForm.kwh_value);
  const irrigationWaterLiters = numericValue(selectedIrrigationPump?.flow_rate_l_per_h) * irrigationHoursTotal;

  const handleCreatePump = async () => {
    if (!pumpForm.name || !pumpForm.power_cv || !pumpForm.flow_rate_l_per_h) return;
    try {
      setSavingPump(true);
      const { data } = await cropService.createIrrigationPump({
        name: pumpForm.name,
        power_cv: pumpForm.power_cv,
        flow_rate_l_per_h: pumpForm.flow_rate_l_per_h,
      });
      setIrrigationPumps((prev) => [...prev, data]);
      setIrrigacaoForm((prev) => ({ ...prev, pump_equipment: data.id }));
      setPumpForm({ name: "", power_cv: "", flow_rate_l_per_h: "" });
      setShowPumpModal(false);
    } catch { console.error("Failed to create irrigation pump"); }
    finally { setSavingPump(false); }
  };

  const handleCreateIrrigacao = async () => {
    if (!plantation || !irrigacaoForm.start_date || !irrigacaoForm.pump_equipment) return;
    try {
      setSavingIrrigacao(true);
      const status = await registerOrQueue(dairyOutboxScope(window.localStorage, organizationId), "irrigation", {
        plantation: plantation.id,
        start_date: irrigacaoForm.start_date,
        end_date: irrigacaoForm.end_date || irrigacaoForm.start_date,
        irrigation_system: irrigacaoForm.irrigation_system,
        pump_equipment: irrigacaoForm.pump_equipment,
        hours_per_day: irrigacaoForm.hours_per_day || null,
        kwh_value: irrigacaoForm.kwh_value || null,
        operator: irrigacaoForm.operator,
      });
      setShowIrrigacao(false);
      setIrrigacaoForm({ start_date: "", end_date: "", irrigation_system: "", pump_equipment: "", hours_per_day: "", kwh_value: "", operator: "" });
      if (status === "queued") { showToast(t("dairy.worksheet.queueSaved"), "success"); return; }
      const { data: r } = await cropService.listIrrigations({ plantation: plantation.id });
      setIrrigations(Array.isArray(r?.results) ? r.results : []);
      await refreshDashboard();
    } catch { console.error("Failed to create irrigation"); }
    finally { setSavingIrrigacao(false); }
  };

  const handlePlantioLineItemChange = async (index: number, itemId: string) => {
    const selectedItem = inventoryItems.find((i) => i.id === itemId);
    if (!selectedItem) {
      setPlantioLines((prev) => updateApplicationLine(prev, index, { item: "", lot: "", unit: "", unit_price: "", total_price: "" }));
      return;
    }
    const newUnit = selectedItem.unidade_medida || "";
    try {
      const { lot, unitPrice } = await getStockLot(itemId);
      setPlantioLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot, unit: newUnit, unit_price: unitPrice }));
    } catch {
      setPlantioLines((prev) => updateApplicationLine(prev, index, { item: itemId, lot: "", unit: newUnit }));
    }
  };

  const handleCreatePlantio = async () => {
    const validLines = plantioLines.filter((line) => line.item && line.quantity);
    if (!plantation || validLines.length === 0) return;
    try {
      setSavingPlantio(true);
      await Promise.all(validLines.map((line) => cropService.createPlanting({
        plantation: plantation.id,
        item: line.item,
        lot: line.lot || null,
        quantity: line.quantity,
        unit: line.unit,
        unit_price: line.unit_price || null,
        total_price: line.total_price || calculateLineTotal(line.quantity, line.unit_price) || "0",
        planting_date: plantioForm.planting_date,
        operator: plantioForm.operator,
        notes: plantioForm.notes,
      })));
      setShowPlantio(false);
      setPlantioForm({ planting_date: "", operator: "", notes: "" });
      setPlantioLines([{ ...emptyPlantioLine }]);
      const { data: plRes } = await cropService.listPlantings({ plantation: plantation.id });
      setPlantings(Array.isArray(plRes?.results) ? plRes.results : []);
      await refreshDashboard();
    } catch { console.error("Failed to create planting"); }
    finally { setSavingPlantio(false); }
  };

  const fmt = (v: string | number | null | undefined, decimals = 2) => {
    if (v === null || v === undefined || v === "") return "-";
    const n = numericValue(v);
    if (!Number.isFinite(n)) return "-";
    return n.toLocaleString(language, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  };

  const money = (v: string | number | null | undefined) => {
    if (v === null || v === undefined || v === "") return "-";
    return numericValue(v).toLocaleString(language, { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const percent = (v: number | null | undefined) => {
    if (v === null || v === undefined || Number.isNaN(v)) return "-";
    return `${v.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  };

  const formatDate = (value?: string | null) => {
    if (!value) return "-";
    return new Date(`${value}T12:00:00`).toLocaleDateString(language);
  };

  if (loading) {
    return (
      <div className="p-4">
        <Skeleton height="40px" width="300px" className="mb-4" />
        <div className="row g-4">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="col-md-3"><Skeleton height="100px" /></div>
          ))}
        </div>
      </div>
    );
  }

  if (!plantation) {
    return <div className="p-4 text-muted">{t("plantations.notFound")}</div>;
  }

  const cultureVisual = getCultureVisual(plantation.crop_name, plantation.name);

  const sumTotalPrice = (records: Array<{ total_price?: string | number | null }>) =>
    records.reduce((acc, record) => acc + numericValue(record.total_price), 0);
  const laborRecordTotal = (record: LaborOperation) => {
    const calculatedTotal = numericValue(record.daily_quantity) * numericValue(record.daily_rate);
    return calculatedTotal > 0 ? calculatedTotal : numericValue(record.total_amount);
  };

  const harvestedKg = harvests.reduce((acc, h) => acc + numericValue(h.yield_kg), 0);
  // Revenue: sales recorded on older harvests plus the production sales ("Venda da produção").
  const harvestRevenue = harvests.reduce((acc, h) => acc + numericValue(h.revenue_amount), 0)
    + cropSales.reduce((acc, sale) => acc + numericValue(sale.total_amount), 0);
  const soldKg = harvests.reduce((acc, h) => acc + (numericValue(h.revenue_amount) > 0 ? numericValue(h.yield_kg) : 0), 0)
    + cropSales.reduce((acc, sale) => acc + (sale.unit === "kg" ? numericValue(sale.quantity) : sale.unit === "ton" ? numericValue(sale.quantity) * 1000 : 0), 0);

  const seedCost = sumTotalPrice(plantings);
  const fertilizationCost = sumTotalPrice(fertilizations);
  const fertigationCost = sumTotalPrice(fertigations);
  // Same cost shown in "Foliares / Defensivos": product + equipment of each application.
  const pesticideCost = pesticides.reduce(
    (acc, record) => acc + numericValue(record.total_price) + (record.equipments || []).reduce((sum, equipment) => sum + numericValue(equipment.total_price), 0),
    0,
  );
  const irrigationCost = irrigations.reduce((acc, record) => acc + numericValue(record.energy_cost), 0);
  const landPreparationCost = landPreparations.reduce((acc, record) => acc + numericValue(record.total_price ?? record.total_amount), 0);
  const laborCost = laborRecords.reduce((acc, record) => acc + laborRecordTotal(record), 0);
  const structureCost = sectorStructureItems.reduce((acc, record) => acc + numericValue(record.total_value), 0);
  const packingCost = harvests.reduce((acc, record) => acc + numericValue(record.packing_cost), 0);

  // Use backend investment_total when available (more accurate — based on financial transactions)
  // Fall back to local sum when backend value is 0 and local sum is positive (initial load before transactions are created)
  const localInvestmentTotal = structureCost + seedCost + fertilizationCost + fertigationCost + pesticideCost + irrigationCost + landPreparationCost + laborCost + packingCost;
  const backendInvestmentTotal = numericValue(plantation.investment_total);
  const investmentTotal = backendInvestmentTotal > 0 ? backendInvestmentTotal : localInvestmentTotal;

  const estimatedProductionKg = numericValue(plantation.estimated_production_kg);
  // Receita estimada — comes from the plantation field (set by the user in the edit form)
  const estimatedRevenue = numericValue(plantation.estimated_revenue);
  const realProfit = harvestRevenue - investmentTotal;
  const roi = investmentTotal > 0 ? (realProfit / investmentTotal) * 100 : null;
  const estimatedProfit = estimatedRevenue > 0 ? estimatedRevenue - investmentTotal : null;

  const custoPorKg = harvestedKg > 0 ? investmentTotal / harvestedKg : null;
  const vendaPorKg = soldKg > 0 ? harvestRevenue / soldKg : null;
  const lucroPorKg = harvestedKg > 0 ? realProfit / harvestedKg : null;

  const costData = [
    { name: t("plantations.structure.title"), value: structureCost },
    { name: t("plantations.operation.seeds.title"), value: seedCost },
    { name: t("plantations.operation.fertilization.title"), value: fertilizationCost + fertigationCost },
    { name: t("plantations.operation.pesticide.title"), value: pesticideCost },
    { name: t("plantations.operation.irrigation.title"), value: irrigationCost },
    { name: t("plantations.common.mechanizedServices"), value: landPreparationCost },
    { name: t("plantations.labor.title"), value: laborCost },
    { name: t("harvestForm.table.packing"), value: packingCost },
  ].filter(item => item.value > 0).map((item, index) => ({ ...item, fill: `var(--chart-${(index % 5) + 1})` }));

  const itemCategories = (item: InventoryItem) =>
    item.categorias?.length ? item.categorias : item.categoria ? [item.categoria] : [];
  const hasItemCategory = (item: InventoryItem, categories: string[]) =>
    itemCategories(item).some((category) => categories.includes(category));

  const seedItems = inventoryItems.filter((item) =>
    hasItemCategory(item, ["semente"]) ||
    (!item.especie_animal && hasItemCategory(item, ["outro"]))
  );
  const nutritionItems = inventoryItems.filter((item) =>
    hasItemCategory(item, ["fertilizante", "corretivo", "material", "outro"]) ||
    (!item.especie_animal && !hasItemCategory(item, ["defensivo", "foliar", "fertirrigacao"]))
  );
  const fertilizerItems = nutritionItems;
  const fertigationItems = inventoryItems.filter((item) =>
    hasItemCategory(item, ["fertirrigacao"])
  );
  const pesticideItems = inventoryItems.filter((item) =>
    hasItemCategory(item, ["defensivo", "foliar"]) ||
    (!item.especie_animal && hasItemCategory(item, ["outro"]))
  );
  const activeAgronomistAlerts = agronomistRecommendations.filter((recommendation) => recommendation.status !== "completed");

  return (
    <div>
      <div className="dashboard-card p-4 mb-4">
        <div className="d-flex align-items-center gap-3 flex-wrap">
          <div className="rounded-xl d-flex align-items-center justify-content-center flex-shrink-0"
            style={{ width: 48, height: 48, background: `color-mix(in srgb, ${cultureVisual.color}, transparent 88%)`, overflow: "hidden" }}>
            <Image src={cultureVisual.image} alt={plantation.crop_name || "Cultura"} width={42} height={42} style={{ objectFit: "cover", borderRadius: 8 }} />
          </div>
          <div className="flex-grow-1 min-w-0">
            <h1 className="fw-black mb-1 text-foreground" style={{ fontSize: "1.75rem" }}>{plantation.name || plantation.crop_name}</h1>
            <div className="text-muted-foreground fw-medium small">{plantation.farm_name} › {plantation.field_name}</div>
          </div>
          <Badge style={{ background: `color-mix(in srgb, ${statusColors[plantation.status] || "var(--muted-foreground)"}, transparent 88%)`, color: statusColors[plantation.status] || "var(--muted-foreground)", fontSize: "0.78rem", fontWeight: 700, padding: "6px 12px", borderRadius: 999 }}>
            {t(`plantations.status.${plantation.status}` as TranslationKey)}
          </Badge>
          {financial && (<Button variant="outline-secondary" size="sm" onClick={() => setShowEdit(true)}>
            <Edit3 size={14} /> {t("plantations.edit")}
          </Button>)}
          {financial && (<Button variant="outline-secondary" size="sm" onClick={handleDelete} title={t("plantations.operation.removeRecord")}>
            <Trash2 size={14} />
          </Button>)}
        </div>
      </div>

      {activeAgronomistAlerts.length > 0 && (
        <div className="dashboard-card p-4 mb-4 border-warning" style={{ background: "color-mix(in srgb, var(--bs-warning), transparent 92%)" }}>
          <div className="d-flex align-items-start justify-content-between gap-3 flex-wrap mb-3">
            <div className="d-flex align-items-start gap-3">
              <div
                className="d-flex align-items-center justify-content-center flex-shrink-0"
                style={{ width: 42, height: 42, borderRadius: 10, background: "var(--bs-warning)", color: "white" }}
              >
                <ClipboardList size={22} />
              </div>
              <div>
                <h2 className="fw-black mb-1" style={{ fontSize: "1.05rem" }}>
                      {t("plantations.detail.agronomistAlerts")}
                </h2>
                <p className="text-muted-foreground small mb-0">
                  {t("plantations.detail.agronomistAlertDescription")}
                </p>
              </div>
            </div>
            <Button variant="outline-secondary" size="sm" onClick={() => router.push(`/home/plantacoes/${id}/agronomo`)}>
              {t("plantations.detail.viewAgronomist")}
            </Button>
          </div>

          <div className="d-flex flex-column gap-3">
            {activeAgronomistAlerts.map((recommendation) => (
              <div key={recommendation.id} className="bg-white border rounded p-3">
                <div className="d-flex align-items-start justify-content-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="d-flex align-items-center gap-2 flex-wrap mb-2">
                      <Badge style={recommendationStatusVariant(recommendation.status)}>{t(`plantations.agronomist.status${recommendation.status === "in_progress" ? "InProgress" : recommendation.status === "completed" ? "Completed" : "Pending"}` as TranslationKey)}</Badge>
                      <span className="small text-muted-foreground">{t("plantations.agronomist.suggestedApplication")} {formatDate(recommendation.suggested_application_date)}</span>
                      <span className="small text-muted-foreground">{t("plantations.agronomist.priority")} {t(`plantations.agronomist.priority${recommendation.priority === "medium" ? "Medium" : recommendation.priority === "high" ? "High" : "Low"}` as TranslationKey)}</span>
                    </div>
                    <div className="fw-bold text-foreground">{recommendation.title}</div>
                    {recommendation.objective && (
                      <div className="small text-muted-foreground mt-1">{recommendation.objective}</div>
                    )}
                    {!!recommendation.products?.length && (
                      <div className="d-flex flex-wrap gap-2 mt-2">
                        {recommendation.products.map((product, productIndex) => (
                          <span key={`${recommendation.id}-${productIndex}`} className="badge bg-success-subtle text-success border border-success-subtle">
                            {product.item_name || t("plantations.agronomist.product")}
                            {product.dose_per_ha ? ` - ${fmt(product.dose_per_ha)} ${product.dose_unit || ""}` : ""}
                            {product.total_quantity ? ` | ${t("plantations.detail.total")}: ${fmt(product.total_quantity)} ${product.total_unit || ""}` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <Button
                    variant="agro"
                    size="sm"
                    disabled={completingRecommendationId === recommendation.id}
                    onClick={() => handleCompleteRecommendation(recommendation.id)}
                  >
                    <CheckCircle2 size={16} />
                    {completingRecommendationId === recommendation.id ? t("plantations.agronomist.completing") : t("plantations.detail.markDone")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Shortcuts */}
      <div className="mb-4">
        <div className="d-flex align-items-end justify-content-between mb-3 gap-3 flex-wrap">
          <div>
            <h2 className="fw-bold mb-1" style={{ fontSize: "1.15rem" }}>{t("plantations.detail.shortcuts")}</h2>
            <p className="text-muted-foreground small mb-0">{t("plantations.detail.shortcutsDescription")}</p>
          </div>
        </div>
        <div className="row g-3">
          {[
            {
              number: 1,
              label: t("plantations.common.mechanizedServices"),
              desc: t("plantations.detail.preparationDescription"),
              stage: shortcutStages.preparo,
              onClick: () => router.push(`/home/plantacoes/${id}/preparo-terra`),
              featuredImage: true,
            },
            {
              number: 2,
              label: t("plantations.operation.fertilization.title"),
              desc: t("plantations.operation.fertilization.subtitle"),
              stage: shortcutStages.adubacao,
              onClick: () => router.push(`/home/plantacoes/${id}/adubacao`),
              featuredImage: true,
            },
            {
              number: 3,
              label: t("plantations.operation.seeds.title"),
              desc: t("plantations.operation.seeds.subtitle"),
              stage: shortcutStages.plantio,
              onClick: () => router.push(`/home/plantacoes/${id}/sementes`),
              featuredImage: true,
            },
            {
              number: 4,
              label: t("plantations.operation.fertigation.title"),
              desc: t("plantations.operation.fertigation.subtitle"),
              stage: shortcutStages.fertirrigacao,
              onClick: () => router.push(`/home/plantacoes/${id}/fertirrigacao`),
              featuredImage: true,
            },
            {
              number: 5,
              label: t("plantations.operation.pesticide.title"),
              desc: t("plantations.operation.pesticide.subtitle"),
              stage: shortcutStages.foliarDefensivos,
              onClick: () => router.push(`/home/plantacoes/${id}/defensivos`),
              featuredImage: true,
            },
            {
              number: 6,
              label: t("plantations.operation.irrigation.title"),
              desc: t("plantations.operation.irrigation.subtitle"),
              stage: shortcutStages.irrigacao,
              onClick: () => router.push(`/home/plantacoes/${id}/irrigacao`),
              featuredImage: true,
            },
            {
              number: 7,
              label: t("plantations.agronomist.title"),
              desc: t("plantations.detail.agronomistDescription"),
              stage: shortcutStages.agronomo,
              onClick: () => router.push(`/home/plantacoes/${id}/agronomo`),
              featuredImage: true,
            },
            {
              number: 8,
              label: t("plantations.labor.title"),
              desc: t("plantations.labor.description"),
              stage: shortcutStages.maoObra,
              onClick: () => router.push(`/home/plantacoes/${id}/mao-obra`),
              featuredImage: true,
            },
            {
              number: 9,
              label: t("plantations.report"),
              desc: t("plantations.history.reportDescription"),
              stage: shortcutStages.relatorio,
              onClick: () => window.open(`/home/plantacoes/${id}/historico`, "_blank", "noopener,noreferrer"),
              featuredImage: true,
            },
            {
              number: 10,
              label: t("plantations.harvest.title"),
              desc: t("plantations.harvest.description"),
              stage: shortcutStages.colheita,
              onClick: () => router.push(`/home/plantacoes/${id}/colheita`),
              featuredImage: true,
            },
          ].filter(shortcut => access?.role !== "operator" || ![1, 8, 9, 10].includes(shortcut.number)).map((shortcut) => (
            <div key={shortcut.number} className="col-12 col-sm-6 col-lg-4 col-xl-3">
              <ShortcutCard
                number={shortcut.number}
                image={shortcut.stage.image}
                label={shortcut.label}
                desc={shortcut.desc}
                onClick={shortcut.onClick}
                featuredImage={shortcut.featuredImage}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Main KPIs */}
      <div className="row g-4 mb-4">
        <div className="col-md-3 col-6">
          <MetricCard icon={<Calendar size={14} />} label={t("plantations.detail.daysCultivation")} value={plantation.days_in_cultivation != null ? `${plantation.days_in_cultivation} ${t("plantations.detail.daysSuffix")}` : "-"} variant="info" />
        </div>
        <div className="col-md-3 col-6">
          <MetricCard icon={<Clock size={14} />} label={t("plantations.detail.daysRemaining")} value={plantation.days_remaining != null ? `${plantation.days_remaining} ${t("plantations.detail.daysSuffix")}` : "-"} variant="warning" />
        </div>
        {financial && (<div className="col-md-3 col-6">
          <MetricCard icon={<DollarSign size={14} />} label={t("plantations.investment")} value={money(investmentTotal)} variant="danger" />
        </div>)}
        <div className="col-md-3 col-6">
          <MetricCard icon={<Ruler size={14} />} label={t("plantations.plantedArea")} value={plantation.planted_area_ha ? `${fmt(plantation.planted_area_ha, 2)} ha` : "-"} variant="info" />
        </div>
      </div>

      {/* Second row — financial KPIs */}
      {financial && (<div className="row g-4 mb-4">
        <div className="col-md-3 col-6">
          <MetricCard icon={<DollarSign size={14} />} label={t("plantations.totalInvested")} value={money(investmentTotal)} variant="danger" />
        </div>
        <div className="col-md-3 col-6">
          <MetricCard
            icon={<Sprout size={14} />}
            label={t("plantations.estimatedRevenue")}
            value={estimatedRevenue > 0 ? money(estimatedRevenue) : t("plantations.detail.notProvided")}
            variant={estimatedRevenue > 0 ? "success" : "info"}
          />
        </div>
        <div className="col-md-3 col-6">
          <MetricCard icon={<DollarSign size={14} />} label={t("plantations.harvest.revenue")} value={money(harvestRevenue)} variant="success" />
        </div>
        <div className="col-md-3 col-6">
          <MetricCard
            icon={<Target size={14} />}
            label={t(estimatedProfit !== null ? "plantations.detail.estimatedProfit" : "plantations.detail.realProfit")}
            value={estimatedProfit !== null ? money(estimatedProfit) : money(realProfit)}
            variant={(estimatedProfit ?? realProfit) >= 0 ? "success" : "danger"}
          />
        </div>
      </div>)}

      {/* Sections */}
      <div className="row g-4">
        {/* Culture Data */}
        <div className="col-md-6">
          <div className="dashboard-card p-4 h-100">
            <h6 className="fw-bold mb-3"><Sprout size={16} className="me-1" /> {t("plantations.crop")}</h6>
            <table className="table table-sm mb-0 agro-table">
              <tbody>
                <tr><td className="text-muted small" style={{ width: "40%" }}>{t("plantations.crop")}</td><td className="fw-medium">{plantation.crop_name}</td></tr>
                <tr><td className="text-muted small">{t("plantations.cropType")}</td><td className="fw-medium">{plantation.crop_type_display || "-"}</td></tr>
                <tr><td className="text-muted small">{t("plantations.variety")}</td><td className="fw-medium">{plantation.variety || "-"}</td></tr>
                <tr><td className="text-muted small">{t("plantations.detail.hybrid")}</td><td className="fw-medium">{plantation.hybrid || "-"}</td></tr>
                <tr><td className="text-muted small">{t("plantations.plants")}</td><td className="fw-medium">{plantation.population ? `${fmt(plantation.population, 0)} /ha` : "-"}</td></tr>
                <tr><td className="text-muted small">{t("plantations.detail.spacing")}</td><td className="fw-medium">{plantation.spacing || "-"}</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Dates */}
        <div className="col-md-6">
          <div className="dashboard-card p-4 h-100">
            <h6 className="fw-bold mb-3"><Calendar size={16} className="me-1" /> {t("plantations.operation.date")}</h6>
            <table className="table table-sm mb-0 agro-table">
              <tbody>
                <tr><td className="text-muted small" style={{ width: "40%" }}>{t("plantations.operation.plantingDate")}</td><td className="fw-medium">{formatDate(plantation.planting_date)}</td></tr>
                <tr><td className="text-muted small">{t("plantations.nextHarvest")}</td><td className="fw-medium">{formatDate(plantation.expected_harvest_date)}</td></tr>
                <tr><td className="text-muted small">{t("plantations.harvest.date")}</td><td className="fw-medium">{formatDate(plantation.actual_harvest_date)}</td></tr>
                <tr><td className="text-muted small">{t("plantations.detail.responsible")}</td><td className="fw-medium">{plantation.responsible_name || "-"}</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Financial Summary */}
        {financial && (<div className="col-md-6">
          <div className="dashboard-card p-4 h-100">
            <h6 className="fw-bold mb-3"><DollarSign size={16} className="me-1" /> {t("plantations.detail.financialSummary")}</h6>
            <table className="table table-sm mb-0 agro-table">
              <tbody>
                <tr><td className="text-muted small" style={{ width: "40%" }}>{t("plantations.totalInvested")}</td><td className="fw-medium">{money(investmentTotal)}</td></tr>
                <tr><td className="text-muted small">{t("plantations.detail.grossRevenue")}</td><td className="fw-medium">{money(harvestRevenue)}</td></tr>
                <tr><td className="text-muted small">{t("plantations.detail.profit")}</td><td className={`fw-medium ${realProfit >= 0 ? "text-success" : "text-danger"}`}>{money(realProfit)}</td></tr>
                <tr><td className="text-muted small">{t("plantations.detail.roi")}</td><td className={`fw-medium ${roi !== null && roi >= 0 ? "text-success" : roi !== null ? "text-danger" : ""}`}>{percent(roi)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>)}

        {/* Production Summary */}
        <div className="col-md-6">
          <div className="dashboard-card p-4 h-100">
            <h6 className="fw-bold mb-3"><Warehouse size={16} className="me-1" /> {t("plantations.detail.productionSummary")}</h6>
            <table className="table table-sm mb-0 agro-table">
              <tbody>
                <tr><td className="text-muted small" style={{ width: "40%" }}>{t("plantations.detail.produced")}</td><td className="fw-medium">{harvestedKg > 0 ? `${fmt(harvestedKg, 0)} kg` : "-"}</td></tr>
                <tr><td className="text-muted small">{t("plantations.detail.sold")}</td><td className="fw-medium">{soldKg > 0 ? `${fmt(soldKg, 0)} kg` : "-"}</td></tr>
                <tr><td className="text-muted small">{t("plantations.plantedArea")}</td><td className="fw-medium">{plantation.planted_area_ha ? `${fmt(plantation.planted_area_ha, 2)} ha` : "-"}</td></tr>
                {financial && (<tr><td className="text-muted small">{t("plantations.detail.costPerKg")}</td><td className="fw-medium">{custoPorKg !== null ? money(custoPorKg) : "-"}</td></tr>)}
                {financial && (<tr><td className="text-muted small">{t("plantations.detail.salePerKg")}</td><td className="fw-medium">{vendaPorKg !== null ? money(vendaPorKg) : "-"}</td></tr>)}
                {financial && (<tr><td className="text-muted small">{t("plantations.detail.profitPerKg")}</td><td className={`fw-medium ${lucroPorKg !== null && lucroPorKg >= 0 ? "text-success" : lucroPorKg !== null ? "text-danger" : ""}`}>{lucroPorKg !== null ? money(lucroPorKg) : "-"}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        {plantation.notes && (
          <div className="col-12">
            <div className="dashboard-card p-4">
              <h6 className="fw-bold mb-2">{t("plantations.notes")}</h6>
              <p className="mb-0 text-muted">{plantation.notes}</p>
            </div>
          </div>
        )}
      </div>

      {/* Charts Row */}
      <div className="row g-4 mb-4 mt-0">
        {financial && (<div className="col-md-6">
          <div className="dashboard-card p-4 h-100">
            <h6 className="fw-bold mb-3">{t("plantations.detail.costComposition")}</h6>
            {costData.length > 0 ? (
              <div style={{ height: 250 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={costData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={80} paddingAngle={5}>
                      {costData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.fill} />)}
                    </Pie>
                    <RechartsTooltip formatter={(value) => money(Array.isArray(value) ? value[0] : value ?? 0)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-muted small">{t("plantations.detail.chartInsufficient")}</p>
            )}
          </div>
        </div>)}

        <div className="col-md-6">
          <div className="dashboard-card p-4 h-100">
            <h6 className="fw-bold mb-3">{t("plantations.detail.harvestProgress")}</h6>
            <div className="mb-3">
              <div className="d-flex justify-content-between small mb-1">
                <span className="text-muted">{t("plantations.detail.productionKg")}</span>
                <span className="fw-medium">{fmt(harvestedKg, 0)} / {fmt(estimatedProductionKg, 0)} kg</span>
              </div>
              <div className="progress" style={{ height: 10 }}>
                <div className="progress-bar bg-success" style={{ width: `${Math.min((harvestedKg / (estimatedProductionKg || 1)) * 100, 100)}%` }} />
              </div>
            </div>
            {financial && (<>
            <div className="mb-3">
              <div className="d-flex justify-content-between small mb-1">
                <span className="text-muted">{t("plantations.detail.realRevenue")}</span>
                <span className="fw-medium">{money(harvestRevenue)}</span>
              </div>
              <div className="progress" style={{ height: 10 }}>
                <div className="progress-bar bg-primary" style={{ width: harvestRevenue > 0 ? "100%" : "0%" }} />
              </div>
            </div>
            <div className="mt-4">
              <Button variant="outline-success" size="sm" className="w-100" onClick={() => router.push(`/home/plantacoes/${id}/colheita`)}>
                {t("plantations.detail.harvestDetails")}
              </Button>
            </div>
            </>)}
          </div>
        </div>
      </div>

      {/* Modal: Novo Plantio */}
      <Modal isOpen={showPlantio} onClose={() => setShowPlantio(false)} title="Registrar Plantio"
        footer={
          <div className="d-flex gap-2 justify-content-end">
            <Button variant="outline-secondary" onClick={() => setShowPlantio(false)}>{t("cattle.form.cancel")}</Button>
            <Button onClick={handleCreatePlantio} disabled={savingPlantio}>{savingPlantio ? t("cattle.form.saving") : t("reproduction.save")}</Button>
          </div>
        }
      >
        <div className="d-flex flex-column gap-3 p-4 p-md-5">
          <div className="d-flex align-items-center justify-content-between gap-2">
            <strong className="small text-success">{t("plantations.detail.seedsUsed")}</strong>
            <Button variant="outline-success" size="sm" onClick={() => setPlantioLines((prev) => [...prev, { ...emptyPlantioLine }])}>+ Adicionar</Button>
          </div>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 agro-table">
              <thead>
                <tr>
                  <th>Semente (Insumo)</th>
                  <th style={{ minWidth: 130 }}>{t("lotReport.quantity")}</th>
                  <th style={{ minWidth: 120 }}>{t("plantations.structure.unit")}</th>
                  {financial && (<th style={{ minWidth: 140 }}>Preço (R$)</th>)}
                  {financial && (<th style={{ minWidth: 150 }}>Valor Total (R$)</th>)}
                  <th className="text-center">{t("lotReport.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {plantioLines.map((line, index) => (
                  <tr key={index}>
                    <td style={{ minWidth: 260 }}>
                      <select className="form-select" value={line.item} onChange={(e) => handlePlantioLineItemChange(index, e.target.value)}>
                        <option value="">{t("plantations.operation.seeds.placeholder")}</option>
                        {seedItems.map((i) => (
                          <option key={i.id} value={i.id}>{i.nome}{i.estoque_atual ? ` (${i.estoque_atual} ${i.unidade_medida})` : ""}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input className="form-control" type="number" step="0.01" value={line.quantity}
                        onChange={(e) => setPlantioLines((prev) => updateApplicationLine(prev, index, { quantity: e.target.value }))} />
                    </td>
                    <td>
                      <select className="form-select" value={line.unit} onChange={(e) => setPlantioLines((prev) => updateApplicationLine(prev, index, { unit: e.target.value }))}>
                        <option value="">{t("reproduction.select")}</option>
                        {unitOptions.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                      </select>
                    </td>
                    {financial && (<td>
                      <input className="form-control bg-light" type="number" step="0.01" value={line.unit_price} readOnly title={t("plantations.detail.autoPriceButton")} />
                    </td>)}
                    {financial && (<td><div className="form-control bg-success-subtle fw-semibold text-success">{money(line.total_price)}</div></td>)}
                    <td className="text-center">
                      <Button variant="outline-danger" size="sm" onClick={() => setPlantioLines((prev) => prev.length === 1 ? [{ ...emptyPlantioLine }] : prev.filter((_, lineIndex) => lineIndex !== index))}><Trash2 size={16} /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {seedItems.length === 0 && (
            <small className="text-muted">{t("plantations.detail.noSeeds")}</small>
          )}
          <div className="d-flex justify-content-between align-items-center rounded border bg-success-subtle px-3 py-2">
            <span className="fw-medium">Total de itens: {plantioLines.filter((line) => line.item).length}</span>
            {financial && (<strong className="text-success">{t("plantations.detail.totalSeeds")} {money(plantioLines.reduce((sum, line) => sum + numericValue(line.total_price), 0))}</strong>)}
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">Data do Plantio</label>
            <input className="form-control" type="date" value={plantioForm.planting_date}
              onChange={(e) => setPlantioForm({ ...plantioForm, planting_date: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("users.role.operator")}</label>
            <input className="form-control" value={plantioForm.operator}
              onChange={(e) => setPlantioForm({ ...plantioForm, operator: e.target.value })} />
          </div>
          <div className="col-12">
            <label className="form-label small fw-medium">{t("reproduction.observations")}</label>
            <textarea className="form-control" rows={2} value={plantioForm.notes}
              onChange={(e) => setPlantioForm({ ...plantioForm, notes: e.target.value })} />
          </div>
        </div>
      </Modal>

      {/* Modal: Nova Adubação */}
      <Modal isOpen={showAdubacao} onClose={() => setShowAdubacao(false)} title="Registrar Adubação"
        footer={<div className="d-flex gap-2 justify-content-end"><Button variant="outline-secondary" onClick={() => setShowAdubacao(false)}>{t("cattle.form.cancel")}</Button><Button variant="outline-success" disabled={savingAdubacao}>{t("plantations.detail.saveDraft")}</Button><Button onClick={handleCreateAdubacao} disabled={savingAdubacao}>{savingAdubacao ? t("cattle.form.saving") : t("plantations.detail.saveFertilization")}</Button></div>}
      >
        <div className="d-flex flex-column gap-3 p-4 p-md-5">
          <div className="d-flex align-items-center justify-content-between gap-2">
            <strong className="small text-success">{t("plantations.detail.fertilizersUsed")}</strong>
            <Button variant="outline-success" size="sm" onClick={() => setAdubacaoLines((prev) => [...prev, { ...emptyAdubacaoLine }])}>+ Adicionar</Button>
          </div>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 agro-table">
              <thead>
                <tr>
                  <th>Fertilizante (Insumo)</th>
                  <th style={{ minWidth: 130 }}>{t("lotReport.quantity")}</th>
                  <th style={{ minWidth: 120 }}>{t("plantations.structure.unit")}</th>
                  {financial && (<th style={{ minWidth: 140 }}>Preço (R$)</th>)}
                  {financial && (<th style={{ minWidth: 150 }}>Valor Total (R$)</th>)}
                  <th className="text-center">{t("lotReport.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {adubacaoLines.map((line, index) => (
                  <tr key={index}>
                    <td style={{ minWidth: 260 }}>
                      <select className="form-select" value={line.item} onChange={(e) => handleAdubacaoLineItemChange(index, e.target.value)}>
                        <option value="">{t("plantations.detail.fertilizerPlaceholder")}</option>
                        {fertilizerItems.map((i) => (
                          <option key={i.id} value={i.id}>{i.nome}{i.estoque_atual ? ` (${i.estoque_atual} ${i.unidade_medida})` : ""}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input className="form-control" type="number" step="0.01" value={line.quantity}
                        onChange={(e) => setAdubacaoLines((prev) => updateApplicationLine(prev, index, { quantity: e.target.value }))} />
                    </td>
                    <td>
                      <select className="form-select" value={line.unit} onChange={(e) => setAdubacaoLines((prev) => updateApplicationLine(prev, index, { unit: e.target.value }))}>
                        <option value="">{t("reproduction.select")}</option>
                        {unitOptions.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                      </select>
                    </td>
                    {financial && (<td>
                      <input className="form-control bg-light" type="number" step="0.01" value={line.unit_price} readOnly title={t("plantations.detail.autoPriceButton")} />
                    </td>)}
                    {financial && (<td><div className="form-control bg-success-subtle fw-semibold text-success">{money(line.total_price)}</div></td>)}
                    <td className="text-center">
                      <Button variant="outline-danger" size="sm" onClick={() => setAdubacaoLines((prev) => prev.length === 1 ? [{ ...emptyAdubacaoLine }] : prev.filter((_, lineIndex) => lineIndex !== index))}><Trash2 size={16} /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {fertilizerItems.length === 0 && (
            <small className="text-muted">{t("plantations.detail.noFertilizer")}</small>
          )}
          <div className="d-flex justify-content-between align-items-center rounded border bg-success-subtle px-3 py-2">
            <span className="fw-medium">Total de itens: {adubacaoLines.filter((line) => line.item).length}</span>
            {financial && (<strong className="text-success">{t("plantations.detail.totalFertilization")} {money(adubacaoLines.reduce((sum, line) => sum + numericValue(line.total_price), 0))}</strong>)}
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("lotReport.date")}</label>
            <input className="form-control" type="date" value={adubacaoForm.application_date} onChange={(e) => setAdubacaoForm({ ...adubacaoForm, application_date: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("users.role.operator")}</label>
            <input className="form-control" value={adubacaoForm.operator} onChange={(e) => setAdubacaoForm({ ...adubacaoForm, operator: e.target.value })} />
          </div>
          <div>
            <label className="form-label small fw-medium">{t("reproduction.observations")}</label>
            <textarea className="form-control" rows={2} maxLength={300} value={adubacaoForm.notes} onChange={(e) => setAdubacaoForm({ ...adubacaoForm, notes: e.target.value })} placeholder={t("plantations.detail.notesFertilizationPlaceholder")} />
            <div className="text-end text-muted small">{adubacaoForm.notes.length}/300</div>
          </div>
        </div>
      </Modal>

      {/* Modal: Nova Fertirrigação */}
      <Modal isOpen={showFertirrigacao} onClose={() => setShowFertirrigacao(false)} title="Registrar Fertirrigação"
        footer={<div className="d-flex gap-2 justify-content-end"><Button variant="outline-secondary" onClick={() => setShowFertirrigacao(false)}>{t("cattle.form.cancel")}</Button><Button onClick={handleCreateFertirrigacao} disabled={savingFertirrigacao}>{savingFertirrigacao ? t("cattle.form.saving") : t("reproduction.save")}</Button></div>}
      >
        <div className="d-flex flex-column gap-3 p-4 p-md-5">
          <div className="d-flex align-items-center justify-content-between gap-2">
            <strong className="small text-success">{t("plantations.detail.suppliesFertigation")}</strong>
            <Button variant="outline-success" size="sm" onClick={() => setFertirrigacaoLines((prev) => [...prev, { ...emptyFertirrigacaoLine }])}>+ Adicionar</Button>
          </div>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 agro-table">
              <thead>
                <tr>
                  <th>{t("plantations.operation.supply")}</th>
                  <th style={{ minWidth: 130 }}>{t("lotReport.quantity")}</th>
                  <th style={{ minWidth: 120 }}>{t("plantations.structure.unit")}</th>
                  {financial && (<th style={{ minWidth: 140 }}>Preço (R$)</th>)}
                  {financial && (<th style={{ minWidth: 150 }}>Valor Total (R$)</th>)}
                  <th className="text-center">{t("lotReport.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {fertirrigacaoLines.map((line, index) => (
                  <tr key={index}>
                    <td style={{ minWidth: 260 }}>
                      <select className="form-select" value={line.item} onChange={(e) => handleFertirrigacaoLineItemChange(index, e.target.value)}>
                        <option value="">{t("plantations.operation.fertigation.placeholder")}</option>
                        {fertigationItems.map((i) => (
                          <option key={i.id} value={i.id}>{i.nome}{i.estoque_atual ? ` (${i.estoque_atual} ${i.unidade_medida})` : ""}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input className="form-control" type="number" step="0.01" value={line.quantity}
                        onChange={(e) => setFertirrigacaoLines((prev) => updateApplicationLine(prev, index, { quantity: e.target.value }))} />
                    </td>
                    <td>
                      <select className="form-select" value={line.unit} onChange={(e) => setFertirrigacaoLines((prev) => updateApplicationLine(prev, index, { unit: e.target.value }))}>
                        <option value="">{t("reproduction.select")}</option>
                        {unitOptions.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                      </select>
                    </td>
                    {financial && (<td>
                      <input className="form-control bg-light" type="number" step="0.01" value={line.unit_price} readOnly title={t("plantations.detail.autoPriceButton")} />
                    </td>)}
                    {financial && (<td><div className="form-control bg-success-subtle fw-semibold text-success">{money(line.total_price)}</div></td>)}
                    <td className="text-center">
                      <Button variant="outline-danger" size="sm" onClick={() => setFertirrigacaoLines((prev) => prev.length === 1 ? [{ ...emptyFertirrigacaoLine }] : prev.filter((_, lineIndex) => lineIndex !== index))}><Trash2 size={16} /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {fertigationItems.length === 0 && (
            <small className="text-muted">{t("plantations.detail.noFertigation")}</small>
          )}
          <div className="d-flex justify-content-between align-items-center rounded border bg-success-subtle px-3 py-2">
            <span className="fw-medium">Total de itens: {fertirrigacaoLines.filter((line) => line.item).length}</span>
            {financial && (<strong className="text-success">{t("plantations.detail.totalFertigation")} {money(fertirrigacaoLines.reduce((sum, line) => sum + numericValue(line.total_price), 0))}</strong>)}
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("lotReport.date")}</label>
            <input className="form-control" type="date" value={fertirrigacaoForm.application_date} onChange={(e) => setFertirrigacaoForm({ ...fertirrigacaoForm, application_date: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("users.role.operator")}</label>
            <input className="form-control" value={fertirrigacaoForm.operator} onChange={(e) => setFertirrigacaoForm({ ...fertirrigacaoForm, operator: e.target.value })} />
          </div>
          <div>
            <label className="form-label small fw-medium">{t("reproduction.observations")}</label>
            <textarea className="form-control" rows={2} maxLength={300} value={fertirrigacaoForm.notes} onChange={(e) => setFertirrigacaoForm({ ...fertirrigacaoForm, notes: e.target.value })} placeholder="Ex.: Volume de calda, setor irrigado, condição do sistema..." />
            <div className="text-end text-muted small">{fertirrigacaoForm.notes.length}/300</div>
          </div>
        </div>
      </Modal>

      {/* Modal: Novo Foliar / Defensivo */}
      <Modal isOpen={showDefensivo} onClose={() => setShowDefensivo(false)} title="Registrar Foliar / Defensivo"
        footer={<div className="d-flex gap-2 justify-content-end"><Button variant="outline-secondary" onClick={() => setShowDefensivo(false)}>{t("cattle.form.cancel")}</Button><Button variant="outline-success" disabled={savingDefensivo}>{t("plantations.detail.saveDraft")}</Button><Button onClick={handleCreateDefensivo} disabled={savingDefensivo}>{savingDefensivo ? t("cattle.form.saving") : "Salvar aplicação"}</Button></div>}
      >
        <div className="d-flex flex-column gap-3 p-4 p-md-5">
          <div className="d-flex align-items-center justify-content-between gap-2">
            <strong className="small text-success">{t("plantations.operation.pesticide.items")}</strong>
            <Button variant="outline-success" size="sm" onClick={() => setDefensivoLines((prev) => [...prev, { ...emptyDefensivoLine }])}>+ Adicionar</Button>
          </div>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 agro-table">
              <thead>
                <tr>
                  <th>{t("plantations.agronomist.product")}</th>
                  <th style={{ minWidth: 160 }}>{t("plantations.labor.workerType")}</th>
                  <th style={{ minWidth: 130 }}>{t("lotReport.quantity")}</th>
                  <th style={{ minWidth: 120 }}>{t("plantations.structure.unit")}</th>
                  {financial && (<th style={{ minWidth: 140 }}>Preço (R$)</th>)}
                  {financial && (<th style={{ minWidth: 150 }}>Valor Total (R$)</th>)}
                  <th className="text-center">{t("lotReport.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {defensivoLines.map((line, index) => (
                  <tr key={index}>
                    <td style={{ minWidth: 260 }}>
                      <select className="form-select" value={line.item} onChange={(e) => handleDefensivoLineItemChange(index, e.target.value)}>
                        <option value="">Selecione um foliar ou defensivo...</option>
                        {pesticideItems.map((i) => (
                          <option key={i.id} value={i.id}>{i.nome}{i.estoque_atual ? ` (${i.estoque_atual} ${i.unidade_medida})` : ""}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select className="form-select" value={line.pesticide_type || "other"} onChange={(e) => setDefensivoLines((prev) => updateApplicationLine(prev, index, { pesticide_type: e.target.value }))}>
                        {pesticideTypeOptions.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                      </select>
                    </td>
                    <td>
                      <input className="form-control" type="number" step="0.01" value={line.quantity}
                        onChange={(e) => setDefensivoLines((prev) => updateApplicationLine(prev, index, { quantity: e.target.value }))} />
                    </td>
                    <td>
                      <select className="form-select" value={line.unit} onChange={(e) => setDefensivoLines((prev) => updateApplicationLine(prev, index, { unit: e.target.value }))}>
                        <option value="">{t("reproduction.select")}</option>
                        {unitOptions.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                      </select>
                    </td>
                    {financial && (<td>
                      <input className="form-control bg-light" type="number" step="0.01" value={line.unit_price} readOnly title={t("plantations.detail.autoPriceButton")} />
                    </td>)}
                    {financial && (<td><div className="form-control bg-success-subtle fw-semibold text-success">{money(line.total_price)}</div></td>)}
                    <td className="text-center">
                      <Button variant="outline-danger" size="sm" onClick={() => setDefensivoLines((prev) => prev.length === 1 ? [{ ...emptyDefensivoLine }] : prev.filter((_, lineIndex) => lineIndex !== index))}><Trash2 size={16} /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pesticideItems.length === 0 && (
            <small className="text-muted">{t("plantations.detail.noPesticide")}</small>
          )}
          <div className="d-flex justify-content-between align-items-center rounded border bg-success-subtle px-3 py-2">
            <span className="fw-medium">Total de itens: {defensivoLines.filter((line) => line.item).length}</span>
            {financial && (<strong className="text-success">{t("plantations.detail.totalApplication")} {money(defensivoLines.reduce((sum, line) => sum + numericValue(line.total_price), 0))}</strong>)}
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("lotReport.date")}</label>
            <input className="form-control" type="date" value={defensivoForm.application_date} onChange={(e) => setDefensivoForm({ ...defensivoForm, application_date: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("users.role.operator")}</label>
            <input className="form-control" value={defensivoForm.operator} onChange={(e) => setDefensivoForm({ ...defensivoForm, operator: e.target.value })} />
          </div>
          <div>
            <label className="form-label small fw-medium">{t("reproduction.observations")}</label>
            <textarea className="form-control" rows={2} maxLength={300} value={defensivoForm.notes} onChange={(e) => setDefensivoForm({ ...defensivoForm, notes: e.target.value })} placeholder="Ex.: Condições climáticas, pragas alvo, recomendações..." />
            <div className="text-end text-muted small">{defensivoForm.notes.length}/300</div>
          </div>

          {/* Equipamentos Utilizados */}
          <div className="border rounded-3 overflow-hidden" style={{ borderColor: "var(--border)" }}>
            <div className="d-flex align-items-center justify-content-between px-3 py-2" style={{ background: "rgba(16, 185, 129, 0.06)", borderBottom: "1px solid var(--border)" }}>
              <strong className="small text-success d-flex align-items-center gap-2">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>
                Equipamentos Utilizados
              </strong>
              <Button variant="outline-success" size="sm" onClick={() => setDefensivoEquipments((prev) => [...prev, { equipment: "", quantity: "", unit_price: "", total_price: "" }])}>
                + Adicionar equipamento
              </Button>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 agro-table">
                <thead>
                  <tr>
                    <th>{t("plantations.detail.equipment")}</th>
                    <th style={{ minWidth: 160 }}>{t("plantations.detail.usedQuantity")}</th>
                    {financial && (<th style={{ minWidth: 160 }}>Valor Unitário (R$)</th>)}
                    {financial && (<th style={{ minWidth: 160 }}>Valor Total (R$)</th>)}
                    <th className="text-center">{t("lotReport.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {defensivoEquipments.map((eq, index) => (
                    <tr key={index}>
                      <td style={{ minWidth: 240 }}>
                        <select className="form-select" value={eq.equipment}
                          onChange={(e) => setDefensivoEquipments((prev) => prev.map((item, i) => i !== index ? item : { ...item, equipment: e.target.value }))}>
                          <option value="">{t("plantations.detail.selectEquipment")}</option>
                          <option value="pulverizador_costal">Pulverizador costal</option>
                          <option value="pulverizador_costal_motorizado">Pulverizador costal motorizado</option>
                          <option value="pulverizador_tratorizado">Pulverizador tratorizado</option>
                          <option value="autopropelido">Autopropelido</option>
                          <option value="drone">Drone</option>
                          <option value="aviao_agricola">Avião agrícola</option>
                          <option value="barra_pulverizacao">Barra de pulverização</option>
                          <option value="outro">{t("reproduction.other")}</option>
                        </select>
                      </td>
                      <td>
                        <input className="form-control" type="number" step="0.01" placeholder="0" value={eq.quantity}
                          onChange={(e) => {
                            const qty = e.target.value;
                            setDefensivoEquipments((prev) => prev.map((item, i) => {
                              if (i !== index) return item;
                              const total = qty && item.unit_price ? (numericValue(qty) * numericValue(item.unit_price)).toFixed(2) : "";
                              return { ...item, quantity: qty, total_price: total };
                            }));
                          }} />
                      </td>
                      <td>
                        <div className="input-group">
                          <span className="input-group-text small">R$</span>
                          <input className="form-control" type="number" step="0.01" placeholder="0,00" value={eq.unit_price}
                            onChange={(e) => {
                              const price = e.target.value;
                              setDefensivoEquipments((prev) => prev.map((item, i) => {
                                if (i !== index) return item;
                                const total = price && item.quantity ? (numericValue(price) * numericValue(item.quantity)).toFixed(2) : "";
                                return { ...item, unit_price: price, total_price: total };
                              }));
                            }} />
                        </div>
                      </td>
                      <td>
                        <div className="form-control bg-success-subtle fw-semibold text-success">
                          {eq.total_price ? money(eq.total_price) : <span className="text-muted">R$ 0,00</span>}
                        </div>
                      </td>
                      <td className="text-center">
                        <Button variant="outline-danger" size="sm"
                          onClick={() => setDefensivoEquipments((prev) => prev.length === 1 ? [{ equipment: "", quantity: "", unit_price: "", total_price: "" }] : prev.filter((_, i) => i !== index))}>
                          <Trash2 size={16} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="d-flex justify-content-end align-items-center px-3 py-2 border-top" style={{ background: "rgba(16, 185, 129, 0.04)" }}>
              <span className="text-muted small me-3">Custo da aplicação (soma dos equipamentos):</span>
              <strong className="text-success">{money(defensivoEquipments.reduce((sum, eq) => sum + numericValue(eq.total_price), 0))}</strong>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal: Nova Irrigação */}
      <Modal isOpen={showIrrigacao} onClose={() => setShowIrrigacao(false)} title="Registrar Irrigação"
        footer={<div className="d-flex gap-2 justify-content-end"><Button variant="outline-secondary" onClick={() => setShowIrrigacao(false)}>{t("cattle.form.cancel")}</Button><Button onClick={handleCreateIrrigacao} disabled={savingIrrigacao}>{savingIrrigacao ? t("cattle.form.saving") : "Salvar irrigação"}</Button></div>}
      >
        <div className="p-4 p-md-5">
          <div className="row g-3">
            <div className="col-6">
            <label className="form-label small fw-medium">Data inicial *</label>
            <input className="form-control" type="date" value={irrigacaoForm.start_date} onChange={(e) => setIrrigacaoForm({ ...irrigacaoForm, start_date: e.target.value, end_date: irrigacaoForm.end_date || e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("notifications.endDate")}</label>
            <input className="form-control" type="date" value={irrigacaoForm.end_date} onChange={(e) => setIrrigacaoForm({ ...irrigacaoForm, end_date: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.operation.irrigationSystem")}</label>
            <select className="form-select" value={irrigacaoForm.irrigation_system} onChange={(e) => setIrrigacaoForm({ ...irrigacaoForm, irrigation_system: e.target.value })}>
              <option value="">{t("reproduction.select")}</option>
              {irrigationSystemOptions.map((system) => <option key={system.value} value={system.value}>{system.label}</option>)}
            </select>
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">Bomba utilizada *</label>
            <div className="input-group">
              <select className="form-select" value={irrigacaoForm.pump_equipment} onChange={(e) => setIrrigacaoForm({ ...irrigacaoForm, pump_equipment: e.target.value })}>
                <option value="">{t("reproduction.select")}</option>
                {irrigationPumps.map((pump) => (
                  <option key={pump.id} value={pump.id}>{pump.name} - {fmt(pump.power_cv)} CV / {fmt(pump.flow_rate_l_per_h, 0)} L/h</option>
                ))}
              </select>
              <Button variant="outline-success" onClick={() => setShowPumpModal(true)} title={t("plantations.operation.addNewPump")}><Plus size={16} /></Button>
            </div>
            {selectedIrrigationPump && (
              <small className="text-muted">Potência convertida: {fmt(selectedIrrigationPump.power_kw)} kW</small>
            )}
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.operation.hoursPerDay")}</label>
            <input className="form-control" type="number" step="0.1" value={irrigacaoForm.hours_per_day} onChange={(e) => setIrrigacaoForm({ ...irrigacaoForm, hours_per_day: e.target.value })} placeholder="Ex.: 6.5" />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.operation.kwhPrice")}</label>
            <input className="form-control" type="number" step="0.0001" value={irrigacaoForm.kwh_value} onChange={(e) => setIrrigacaoForm({ ...irrigacaoForm, kwh_value: e.target.value })} />
          </div>
          <div className="col-12">
            <label className="form-label small fw-medium">{t("users.role.operator")}</label>
            <input className="form-control" value={irrigacaoForm.operator} onChange={(e) => setIrrigacaoForm({ ...irrigacaoForm, operator: e.target.value })} />
          </div>
          <div className="col-12">
            <div className="rounded border bg-success-subtle p-3">
              <div className="row g-3 small">
                <div className="col-6 col-md-3"><span className="text-muted d-block">{t("plantations.operation.daysInPeriod")}</span><strong>{irrigationDays}  {t("animalDetail.day")}{irrigationDays === 1 ? "" : "s"}</strong></div>
                <div className="col-6 col-md-3"><span className="text-muted d-block">{t("plantations.operation.totalHours")}</span><strong>{fmt(irrigationHoursTotal)} h</strong></div>
                <div className="col-6 col-md-3"><span className="text-muted d-block">{t("plantations.operation.energy")}</span><strong>{fmt(irrigationEnergyKwh)} kWh</strong></div>
                <div className="col-6 col-md-3"><span className="text-muted d-block">Custo energia</span><strong>{money(irrigationEnergyCost)}</strong></div>
                <div className="col-12"><span className="text-muted d-block">{t("plantations.operation.totalWater")}</span><strong>{fmt(irrigationWaterLiters, 0)} L</strong></div>
              </div>
            </div>
          </div>
        </div>
        </div>
      </Modal>

      <Modal isOpen={showPumpModal} onClose={() => setShowPumpModal(false)} title="Cadastrar Bomba"
        footer={<div className="d-flex gap-2 justify-content-end"><Button variant="outline-secondary" onClick={() => setShowPumpModal(false)}>{t("cattle.form.cancel")}</Button><Button onClick={handleCreatePump} disabled={savingPump}>{savingPump ? t("cattle.form.saving") : t("plantations.detail.savePump")}</Button></div>}
      >
        <div className="p-4 p-md-5">
          <div className="row g-3">
            <div className="col-12">
            <label className="form-label small fw-medium">{t("plantations.detail.pumpName")}</label>
            <input className="form-control" value={pumpForm.name} onChange={(e) => setPumpForm({ ...pumpForm, name: e.target.value })} placeholder="Ex.: Bomba poço 01" />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.detail.power")}</label>
            <input className="form-control" type="number" step="0.01" value={pumpForm.power_cv} onChange={(e) => setPumpForm({ ...pumpForm, power_cv: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.detail.convertedPower")}</label>
            <div className="form-control bg-light">{fmt(cvToKw(pumpForm.power_cv))} kW</div>
          </div>
          <div className="col-12">
            <label className="form-label small fw-medium">{t("plantations.detail.flow")}</label>
            <input className="form-control" type="number" step="0.01" value={pumpForm.flow_rate_l_per_h} onChange={(e) => setPumpForm({ ...pumpForm, flow_rate_l_per_h: e.target.value })} />
          </div>
        </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal isOpen={showEdit} onClose={() => setShowEdit(false)} title="Editar Plantação"
        footer={
          <div className="d-flex gap-2 justify-content-end">
            <Button variant="outline-secondary" onClick={() => setShowEdit(false)}>{t("cattle.form.cancel")}</Button>
            <Button onClick={handleSaveEdit} disabled={saving}>{saving ? t("cattle.form.saving") : t("reproduction.save")}</Button>
          </div>
        }
      >
        <div className="p-4 p-md-5">
          <div className="row g-3">
            <div className="col-12">
            <label className="form-label small fw-medium">{t("cattleReproduction.name")}</label>
            <input className="form-control" value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("crops.culture")}</label>
            <input className="form-control" value={editForm.crop_name}
              onChange={(e) => setEditForm({ ...editForm, crop_name: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("users.columnStatus")}</label>
            <select className="form-select" value={editForm.status}
              onChange={(e) => setEditForm({ ...editForm, status: e.target.value as PlantationStatus })}>
              {statusOptions.map((status) => (<option key={status} value={status}>{t(`plantations.status.${status}` as TranslationKey)}</option>))}
            </select>
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.seedVariety")}</label>
            <input className="form-control" value={editForm.variety}
              onChange={(e) => setEditForm({ ...editForm, variety: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.detail.area")}</label>
            <input className="form-control" type="number" step="0.01" value={editForm.planted_area_ha}
              onChange={(e) => setEditForm({ ...editForm, planted_area_ha: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.detail.population")}</label>
            <input className="form-control" type="number" value={editForm.population}
              onChange={(e) => setEditForm({ ...editForm, population: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">{t("plantations.detail.spacing")}</label>
            <input className="form-control" value={editForm.spacing}
              onChange={(e) => setEditForm({ ...editForm, spacing: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">Data Plantio</label>
            <input className="form-control" type="date" value={editForm.planting_date}
              onChange={(e) => setEditForm({ ...editForm, planting_date: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">Previsão Colheita</label>
            <input className="form-control" type="date" value={editForm.expected_harvest_date}
              onChange={(e) => setEditForm({ ...editForm, expected_harvest_date: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">Colheita Real</label>
            <input className="form-control" type="date" value={editForm.actual_harvest_date}
              onChange={(e) => setEditForm({ ...editForm, actual_harvest_date: e.target.value })} />
          </div>
          <div className="col-12"><hr className="my-1" /><small className="text-muted fw-bold text-uppercase" style={{ fontSize: "0.65rem", letterSpacing: "0.08em" }}>Estimativas de Produção e Receita</small></div>
          <div className="col-6">
            <label className="form-label small fw-medium">Receita Estimada (R$)</label>
            <input className="form-control" type="number" step="0.01" min="0" placeholder="Ex: 150000.00" value={editForm.estimated_revenue}
              onChange={(e) => setEditForm({ ...editForm, estimated_revenue: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">Produção Estimada (kg)</label>
            <input className="form-control" type="number" step="0.01" min="0" placeholder="Ex: 5400" value={editForm.estimated_production_kg}
              onChange={(e) => setEditForm({ ...editForm, estimated_production_kg: e.target.value })} />
          </div>
          <div className="col-6">
            <label className="form-label small fw-medium">Sacas Estimadas (sc)</label>
            <input className="form-control" type="number" step="0.01" min="0" placeholder={t("plantations.exampleDays")} value={editForm.estimated_bags}
              onChange={(e) => setEditForm({ ...editForm, estimated_bags: e.target.value })} />
          </div>
        </div>
        </div>
      </Modal>
    </div>
  );
}
