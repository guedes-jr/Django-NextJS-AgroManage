"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Package,
  Plus,
  Search,
  Syringe,
  Wheat,
  Box,
  Activity,
  RefreshCw,
  FlaskConical,
  Sprout,
  ShieldCheck,
  Mountain,
  Pencil,
  Trash2,
} from "lucide-react";
import { apiClient } from "@/services/api";
import { InventoryFormModal, type InventoryCategory } from "@/components/dashboard/InventoryFormModal";
import { QuickMovementModal } from "@/components/dashboard/QuickMovementModal";
import { Badge } from "@/components/ui/Badge";
import { useOrganizationLocale } from "@/lib/locale";
import "@/app/home/estoque/estoque.css";

type InventoryItem = {
  id: string;
  nome: string;
  categoria: string;
  categoria_display: string;
  categorias?: string[];
  categorias_display?: string[];
  unidade_medida: string;
  estoque_atual: string;
  estoque_minimo: string;
  custo_medio?: string;
  ativo: boolean;
};

type ProductModalInitialData = Partial<InventoryItem> & {
  item_id?: string;
  ultimo_custo?: string | number;
  fabricante?: string;
  especie_animal?: string;
  segmento?: string;
};

type PaginatedResponse<T> = {
  count: number;
  total_pages: number;
  results: T[];
};

const CATEGORY_MODAL_MAP: Record<string, InventoryCategory> = {
  racao: "racao",
  nucleo: "nucleo",
  suplemento: "suplemento",
  semente: "semente",
  fertilizante: "fertilizante",
  fertirrigacao: "fertirrigacao",
  defensivo: "defensivo",
  corretivo: "corretivo",
  medicamento: "medicamento",
  vacina: "vacina",
  medicamento_vacina: "medicamento_vacina",
  material: "material",
  semen: "semen",
};

const CATEGORY_ICONS: Record<string, ReactNode> = {
  racao: <Wheat size={16} />,
  nucleo: <Box size={16} />,
  suplemento: <Package size={16} />,
  semente: <Sprout size={16} />,
  fertilizante: <LeafIcon />,
  fertirrigacao: <FlaskConical size={16} />,
  defensivo: <ShieldCheck size={16} />,
  corretivo: <Mountain size={16} />,
  medicamento: <Activity size={16} />,
  vacina: <Syringe size={16} />,
  medicamento_vacina: <Syringe size={16} />,
  semen: <FlaskConical size={16} />,
};

function LeafIcon() {
  return <Sprout size={16} />;
}

function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function ProdutosDashboard() {
  const { language, t } = useOrganizationLocale();
  const money = (value: string | number | null | undefined) => toNumber(value).toLocaleString(language, {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("todas");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [modalConfig, setModalConfig] = useState<{ open: boolean; category?: InventoryCategory; initialData?: ProductModalInitialData }>({ open: false });
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [askMovementModal, setAskMovementModal] = useState<{ open: boolean; item: any }>({ open: false, item: null });
  const [movementModalConfig, setMovementModalConfig] = useState<{ open: boolean; item: any; type: "in" | "out" }>({ open: false, item: null, type: "in" });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const searchParams = useSearchParams();

  useEffect(() => {
    const openModalParam = searchParams.get("openModal");
    const categoryParam = searchParams.get("category");
    if (openModalParam === "true" && categoryParam) {
      setModalConfig({
        open: true,
        category: categoryParam as InventoryCategory
      });
    }

    const statusParam = searchParams.get("status");
    if (statusParam) {
      setStatusFilter(statusParam);
    }
  }, [searchParams]);

  const fetchItems = useCallback(async (targetPage = 1, opts?: { search?: string; categoria?: string; status?: string }) => {
    const accessToken = localStorage.getItem("access_token");

    if (!accessToken) {
      console.warn("Sem access_token ao buscar produtos.");
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const params: Record<string, unknown> = { page: targetPage, page_size: 20 };
      const resolvedSearch  = opts?.search  ?? searchTerm;
      const resolvedCat     = opts?.categoria ?? categoryFilter;
      const resolvedStatus  = opts?.status    ?? statusFilter;

      if (resolvedSearch)  params.search   = resolvedSearch;
      if (resolvedCat && resolvedCat !== "todas") params.categoria = resolvedCat;
      if (resolvedStatus && resolvedStatus !== "todos") params.status = resolvedStatus;

      const { data } = await apiClient.get<PaginatedResponse<InventoryItem>>("/inventory/items/", { params });

      setItems(Array.isArray(data?.results) ? data.results : []);
      setTotalPages(data?.total_pages || 1);
      setTotalCount(data?.count || 0);
      setPage(targetPage);
    } catch (error: any) {
      console.error("Erro ao buscar produtos:", error?.response?.data || error?.message);
      setItems([]);
      setTotalPages(1);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounce search term before hitting the backend
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearchChange = (query: string) => {
    setSearchTerm(query);
    // Autocomplete suggestions (3+ chars)
    if (query.length >= 3) {
      setIsLoadingSuggestions(true);
      setShowSuggestions(true);
      apiClient.get("/inventory/items/all_items/", { params: { search: query, limit: 5 } })
        .then(({ data }) => setSuggestions(data || []))
        .catch(() => {})
        .finally(() => setIsLoadingSuggestions(false));
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
    // Debounce the paginated list refetch
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      fetchItems(1, { search: query, categoria: categoryFilter, status: statusFilter });
    }, 400);
  };

  const handleSelectSuggestion = (produto: any) => {
    setSearchTerm("");
    setShowSuggestions(false);
    setModalConfig({
      open: true,
      category: CATEGORY_MODAL_MAP[produto.categoria] || "outro",
      initialData: {
        nome: produto.name,
        categoria: produto.categoria,
        categorias: produto.categorias || [produto.categoria],
        unidade_medida: produto.unidade_medida,
        fabricante: produto.fabricante,
        especie_animal: produto.especie_animal,
        segmento: produto.segmento ?? "",
        item_id: produto.id,
        ultimo_custo: produto.custo_medio || produto.ultimo_custo,
        custo_medio: produto.custo_medio,
      }
    });
  };

  useEffect(() => {
    const initialSearch = searchParams.get("search") || "";
    let active = true;
    fetchItems(1, { search: initialSearch }).then(() => {
      if (active) setSearchTerm(initialSearch);
    });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Refetch when category or status filter changes (reset to page 1)
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) { isFirstRender.current = false; return; }
    fetchItems(1, { search: searchTerm, categoria: categoryFilter, status: statusFilter });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryFilter, statusFilter]);

  const handleSaveItems = async (newItems: any[]) => {
    const payload = newItems.map((row) => ({
      nome: row.nome,
      categoria: row.categoria,
      categorias: row.categorias || [row.categoria],
      unidade_medida: row.unidade_medida,
      fabricante: row.fabricante || "",
      especie_animal: row.especie_animal || "",
      segmento: row.segmento || "",
      composicao: row.composicao || "",
      local_armazenamento: row.local_armazenamento || "",
      fornecedor: row.fornecedor || null,
      estoque_minimo: parseFloat(row.estoque_minimo) || 0,
      custo_unitario: parseFloat(row.custo_unitario) || 0,
      carencia_dias: parseInt(row.carencia_dias, 10) || 0,
      temperatura_minima: row.temperatura_minima ? parseFloat(row.temperatura_minima) : undefined,
      temperatura_maxima: row.temperatura_maxima ? parseFloat(row.temperatura_maxima) : undefined,
      doses_por_embalagem: row.doses_por_embalagem ? parseInt(row.doses_por_embalagem, 10) : undefined,
      peso_embalagem: row.peso_embalagem ? parseFloat(row.peso_embalagem) : undefined,
      volume_por_dose: row.volume_por_dose ? parseFloat(row.volume_por_dose) : undefined,
      proteina_bruta: row.proteina_bruta === "" || row.proteina_bruta == null ? null : Number(String(row.proteina_bruta).replace(",", ".")),
    }));

    const editingItemId = newItems[0]?.item_id;
    if (editingItemId) {
      const itemPayload = {
        nome: payload[0].nome,
        categoria: payload[0].categoria,
        categorias: payload[0].categorias,
        unidade_medida: payload[0].unidade_medida,
        fabricante: payload[0].fabricante,
        especie_animal: payload[0].especie_animal,
        segmento: payload[0].segmento,
        composicao: payload[0].composicao,
        estoque_minimo: payload[0].estoque_minimo,
        carencia_dias: payload[0].carencia_dias,
        temperatura_minima: payload[0].temperatura_minima,
        temperatura_maxima: payload[0].temperatura_maxima,
        doses_por_embalagem: payload[0].doses_por_embalagem,
        peso_embalagem: payload[0].peso_embalagem,
        volume_por_dose: payload[0].volume_por_dose,
        proteina_bruta: payload[0].proteina_bruta,
      };
      await apiClient.patch(`/inventory/items/${editingItemId}/`, itemPayload);
      await fetchItems(page);
      return;
    }

    const { data: createdItems } = await apiClient.post("/inventory/items/bulk_create/", payload);
    await fetchItems(1);

    if (createdItems && createdItems.length > 0) {
      setAskMovementModal({
        open: true,
        item: createdItems[0]
      });
    }
  };

  const handleDeleteItem = async (item: InventoryItem) => {
    const confirmed = window.confirm(
      t("inventory.products.removeConfirm", { name: item.nome })
    );
    if (!confirmed) return;

    try {
      setDeletingId(item.id);
      await apiClient.delete(`/inventory/items/${item.id}/`);
      await fetchItems(page);
    } catch (error: any) {
      console.error("Erro ao remover produto:", error?.response?.data || error);
      alert(error?.response?.data?.detail || t("inventory.products.removeFailed"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleEditItem = (item: InventoryItem) => {
    setModalConfig({
      open: true,
      category: CATEGORY_MODAL_MAP[item.categoria] || "outro",
      initialData: {
        ...item,
        item_id: item.id,
        ultimo_custo: item.custo_medio || 0,
      },
    });
  };

  // filteredItems: just the current page (filtering already done in backend)
  const filteredItems = items;

  const stats = useMemo(() => {
    const total = items.length;
    const baixos = items.filter((item) => toNumber(item.estoque_atual) <= toNumber(item.estoque_minimo)).length;
    const totalEstoque = items.reduce((acc, item) => acc + toNumber(item.estoque_atual), 0);
    return { total, baixos, totalEstoque };
  }, [items]);

  return (
    <div className="inventory-container pb-5">
      <div className="mb-4">
        <nav className="d-flex align-items-center gap-2 small text-muted-foreground mb-4">
          <Link href="/home/estoque/resumo" className="text-decoration-none text-muted-foreground hover-text-primary">
            {t("inventory.home.title")}
          </Link>
          <ChevronRight size={14} />
          <span className="fw-semibold text-foreground">{t("inventory.home.products")}</span>
        </nav>

        <h1 className="fw-black mb-1" style={{ fontSize: "2.25rem", letterSpacing: "-0.04em", color: "var(--foreground)" }}>
          {t("inventory.home.products")}
        </h1>
        <p className="mb-0 text-muted-foreground fw-medium">
          {t("inventory.home.description")}
        </p>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-12 col-md-4">
          <div className="dashboard-card p-4">
            <div className="text-muted-foreground small fw-bold text-uppercase mb-1">{t("inventory.products.registered")}</div>
            <div className="fw-black text-foreground" style={{ fontSize: "1.5rem" }}>{stats.total.toLocaleString(language)}</div>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="dashboard-card p-4">
            <div className="text-muted-foreground small fw-bold text-uppercase mb-1">{t("inventory.products.totalQuantity")}</div>
            <div className="fw-black text-foreground" style={{ fontSize: "1.5rem" }}>{stats.totalEstoque.toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div
            className="dashboard-card p-4"
            style={{ cursor: "pointer", transition: "transform 0.2s" }}
            onClick={() => setStatusFilter("baixo")}
            title={t("inventory.products.lowStock")}
          >
            <div className="text-muted-foreground small fw-bold text-uppercase mb-1">{t("inventory.products.lowStock")}</div>
            <div className="fw-black text-warning" style={{ fontSize: "1.5rem" }}>{stats.baixos.toLocaleString(language)}</div>
          </div>
        </div>
      </div>

      <div className="alert-banner mb-4">
        <div className="d-flex align-items-center gap-3">
          <AlertTriangle className="text-warning" size={22} />
          <div className="fw-bold text-orange-950">
            {t("inventory.products.lowAlert", {
              count: stats.baixos.toLocaleString(language),
              items: t(stats.baixos === 1 ? "inventory.products.oneItem" : "inventory.products.manyItems"),
            })}
          </div>
        </div>
      </div>

      <div className="mb-4">
        <div className="d-flex align-items-center justify-content-between mb-3">
          <h3 className="fw-bold mb-0" style={{ fontSize: "1.1rem" }}>{t("inventory.products.newProducts")}</h3>
        </div>
        <div className="d-flex flex-wrap gap-3 align-items-stretch">
          <button
            className="btn px-4 d-flex flex-column align-items-center justify-content-center gap-2 rounded-xl border-0 shadow-sm"
            style={{ minWidth: "140px", background: "var(--primary)", color: "white" }}
            onClick={() => setModalConfig({ open: true })}
          >
            <Plus size={24} strokeWidth={3} />
            <span className="fw-bold">{t("inventory.products.newProduct")}</span>
          </button>
          {[
            { key: "racao", titleKey: "inventory.products.feed", descKey: "inventory.products.feedDescription", color: "oklch(0.7 0.15 85)" },
            { key: "nucleo", titleKey: "inventory.products.supplements", descKey: "inventory.products.supplementsDescription", color: "oklch(0.65 0.16 230)" },
            { key: "medicamento_vacina", titleKey: "inventory.products.medicines", descKey: "inventory.products.medicinesDescription", color: "oklch(0.7 0.18 25)" },
            { key: "fertilizante", titleKey: "inventory.products.fertilizers", descKey: "inventory.products.fertilizersDescription", color: "oklch(0.68 0.16 120)" },
            { key: "fertirrigacao", titleKey: "inventory.products.fertigation", descKey: "inventory.products.fertigationDescription", color: "oklch(0.62 0.14 205)" },
            { key: "semente", titleKey: "inventory.products.seeds", descKey: "inventory.products.seedsDescription", color: "oklch(0.62 0.16 145)" },
            { key: "defensivo", titleKey: "inventory.products.cropProtection", descKey: "inventory.products.cropProtectionDescription", color: "oklch(0.62 0.14 220)" },
            { key: "corretivo", titleKey: "inventory.products.amendments", descKey: "inventory.products.amendmentsDescription", color: "oklch(0.55 0.12 70)" },
            { key: "semen", titleKey: "inventory.products.semen", descKey: "inventory.products.semenDescription", color: "oklch(0.65 0.22 350)" },
            { key: "material", titleKey: "inventory.products.otherMaterials", descKey: "inventory.products.otherDescription", color: "oklch(0.6 0.05 240)" },
          ].map((cat) => (
            <button
              key={cat.key}
              type="button"
              className="inv-category-card"
              style={{ border: "none", background: "var(--inv-card-bg)" }}
              onClick={() => setModalConfig({ open: true, category: CATEGORY_MODAL_MAP[cat.key] })}
            >
              <div
                className="inv-category-icon"
                style={{
                  background: `color-mix(in srgb, ${cat.color}, transparent 85%)`,
                  color: cat.color,
                }}
              >
                {CATEGORY_ICONS[cat.key] || <Package size={16} />}
              </div>
              <div>
                <div className="inv-category-title">{t(cat.titleKey as Parameters<typeof t>[0])}</div>
                <div className="inv-category-desc">{t(cat.descKey as Parameters<typeof t>[0])}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="dashboard-card p-3 mb-3">
        <div className="row g-3 align-items-center">
          <div className="col-12 col-lg-4 position-relative">
            <div className="position-relative">
              <Search size={16} className="position-absolute text-muted-foreground" style={{ left: "12px", top: "50%", transform: "translateY(-50%)", zIndex: 10 }} />
              <input
                type="text"
                className="form-control ps-5 rounded-xl border-2 transition-all focus-ring"
                placeholder={t("inventory.products.search")}
                value={searchTerm}
                onChange={(e) => handleSearchChange(e.target.value)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
              />
              {isLoadingSuggestions && (
                <RefreshCw size={14} className="position-absolute animate-spin text-primary" style={{ right: "12px", top: "50%", transform: "translateY(-50%)" }} />
              )}
            </div>

            {showSuggestions && suggestions.length > 0 && (
              <div className="position-absolute w-100 mt-2 bg-white border border-border rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2" style={{ zIndex: 1100 }}>
                <div className="p-2 bg-muted/10 text-xs fw-black text-muted-foreground text-uppercase border-bottom" style={{ letterSpacing: '0.05em' }}>
                  {t("inventory.products.searchResults")}
                </div>
                {suggestions.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 cursor-pointer hover-bg-primary/5 transition-colors d-flex align-items-center justify-content-between border-bottom last-border-0"
                    onClick={() => handleSelectSuggestion(p)}
                  >
                    <div className="d-flex align-items-center gap-3">
                      <div className="p-2 rounded-lg bg-muted/20 text-muted-foreground">
                        <Package size={16} />
                      </div>
                      <div>
                        <div className="fw-bold text-foreground small">{p.name}</div>
                        <div className="text-xs text-muted-foreground">{p.categorias_display?.join(", ") || p.categoria_display} • {p.unidade_medida}</div>
                      </div>
                    </div>
                    <div className="badge bg-primary/10 text-primary text-xs rounded-pill px-2 py-1">
                      {t("inventory.products.selectSuggestion")}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="col-6 col-lg-3">
            <select className="form-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="todas">{t("inventory.products.allCategories")}</option>
              <option value="racao">{t("inventory.products.feed")}</option>
              <option value="nucleo">{t("inventory.products.supplements")}</option>
              <option value="suplemento">{t("inventory.products.animalSupplements")}</option>
              <option value="medicamento_vacina">{t("inventory.products.medicines")}</option>
              <option value="fertilizante">{t("inventory.products.fertilizers")}</option>
              <option value="fertirrigacao">{t("inventory.products.fertigation")}</option>
              <option value="semente">{t("inventory.products.seeds")}</option>
              <option value="defensivo">{t("inventory.products.cropProtection")}</option>
              <option value="corretivo">{t("inventory.products.amendments")}</option>
              <option value="semen">{t("inventory.products.semen")}</option>
              <option value="material">{t("inventory.products.otherMaterials")}</option>
            </select>
          </div>
          <div className="col-6 col-lg-3">
            <select className="form-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="todos">{t("inventory.products.allStatuses")}</option>
              <option value="normal">{t("inventory.products.normal")}</option>
              <option value="baixo">{t("inventory.products.lowStock")}</option>
            </select>
          </div>
          <div className="col-12 col-lg-2">
            <button className="btn w-100 fw-semibold" style={{ background: "var(--primary)", color: "white" }} onClick={() => setModalConfig({ open: true })}>
              <Plus size={16} className="me-1" />
              {t("inventory.products.newProduct")}
            </button>
          </div>
        </div>
      </div>

      <div className="dashboard-card p-0 overflow-hidden">
        {loading ? (
          <div className="p-5 text-center text-muted-foreground">{t("inventory.products.loading")}</div>
        ) : (
          <div className="table-responsive">
            <table className="table mb-0 align-middle">
              <thead className="bg-muted/30">
                <tr>
                  <th className="px-4 py-3 border-0 small fw-bold text-muted-foreground">{t("inventory.products.product")}</th>
                  <th className="px-3 py-3 border-0 small fw-bold text-muted-foreground">{t("stock.category")}</th>
                  <th className="px-3 py-3 border-0 small fw-bold text-muted-foreground">{t("stock.currentStock")}</th>
                  <th className="px-3 py-3 border-0 small fw-bold text-muted-foreground">{t("stock.unit")}</th>
                  <th className="px-3 py-3 border-0 small fw-bold text-muted-foreground">{t("stock.unitValue")}</th>
                  <th className="px-3 py-3 border-0 small fw-bold text-muted-foreground">{t("inventory.products.minimum")}</th>
                  <th className="px-3 py-3 border-0 small fw-bold text-muted-foreground">{t("stock.status")}</th>
                  <th className="px-4 py-3 border-0 small fw-bold text-muted-foreground text-end">{t("inventory.products.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-5 text-muted-foreground">
                      {t("inventory.products.noItems")}
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const baixo = toNumber(item.estoque_atual) <= toNumber(item.estoque_minimo);
                    return (
                      <tr key={item.id} className="border-bottom border-border">
                        <td className="px-4 py-3 fw-semibold">{item.nome}</td>
                        <td className="px-3 py-3">
                          <div className="d-flex flex-wrap gap-1">
                            {(item.categorias?.length ? item.categorias : [item.categoria]).map((category, index) => {
                              const categoryKeys: Record<string, string> = {
                                racao: "inventory.products.feed",
                                nucleo: "inventory.products.supplements",
                                suplemento: "inventory.products.animalSupplements",
                                semente: "inventory.products.seeds",
                                fertilizante: "inventory.products.fertilizers",
                                fertirrigacao: "inventory.products.fertigation",
                                defensivo: "inventory.products.cropProtection",
                                corretivo: "inventory.products.amendments",
                                medicamento: "inventory.products.medicines",
                                vacina: "inventory.products.medicines",
                                medicamento_vacina: "inventory.products.medicines",
                                semen: "inventory.products.semen",
                                material: "inventory.products.otherMaterials",
                              };
                              const key = categoryKeys[category];
                              const label = key ? t(key as Parameters<typeof t>[0]) : item.categorias_display?.[index] || item.categoria_display;
                              return <Badge key={category} variant="default" className="text-xs">{label}</Badge>;
                            })}
                          </div>
                        </td>
                        <td className="px-3 py-3">{toNumber(item.estoque_atual).toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-3">{item.unidade_medida}</td>
                        <td className="px-3 py-3 fw-semibold">{money(item.custo_medio)}</td>
                        <td className="px-3 py-3">{toNumber(item.estoque_minimo).toLocaleString(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-3">
                          <Badge variant={baixo ? "warning" : "success"} className="text-xs">
                            {baixo ? t("inventory.products.low") : t("inventory.products.normal")}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="d-inline-flex align-items-center justify-content-end gap-2">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                              onClick={() => handleEditItem(item)}
                              title={t("inventory.products.editTitle")}
                            >
                              <Pencil size={14} />
                              {t("inventory.products.edit")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                              onClick={() => handleDeleteItem(item)}
                              disabled={deletingId === item.id}
                              title={t("inventory.products.removeTitle")}
                            >
                              <Trash2 size={14} />
                              {deletingId === item.id ? t("inventory.products.removing") : t("inventory.products.remove")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="d-flex align-items-center justify-content-between mt-3">
        <div className="text-muted-foreground small">{t("inventory.products.showing", { page: page.toLocaleString(language), pages: totalPages.toLocaleString(language), count: totalCount.toLocaleString(language) })}</div>
        <div className="d-flex gap-2">
          <button className="btn btn-light btn-sm" disabled={page <= 1} onClick={() => fetchItems(page - 1, { search: searchTerm, categoria: categoryFilter, status: statusFilter })}>
            <ChevronLeft size={14} />
          </button>
          <button className="btn btn-light btn-sm" disabled={page >= totalPages} onClick={() => fetchItems(page + 1, { search: searchTerm, categoria: categoryFilter, status: statusFilter })}>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <InventoryFormModal
        isOpen={modalConfig.open}
        onClose={() => setModalConfig({ open: false })}
        category={modalConfig.category}
        onSave={handleSaveItems}
        initialData={modalConfig.initialData}
      />

      {/* ─── Confirmation Modal ─── */}
      {askMovementModal.open && (
        <div className="modal-root" style={{ position: 'relative', zIndex: 1150 }}>
          <div
            className="modal-backdrop"
            style={{ 
              position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
              background: "rgba(0, 0, 0, 0.4)", backdropFilter: "blur(4px)", zIndex: 1140 
            }}
            onClick={() => setAskMovementModal({ open: false, item: null })}
          />
          <div 
            className="modal-container"
            style={{ 
              position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1150,
              pointerEvents: 'none', padding: '1rem'
            }}
          >
            <div
              className="modal-content text-center p-5"
              style={{ 
                maxWidth: "440px", width: "100%", pointerEvents: 'auto',
                background: "#fdfdfb", borderRadius: "1.5rem",
                boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
                border: "1px solid #e2e8f0"
              }}
            >
              <div className="mb-3 d-inline-flex align-items-center justify-content-center animate-bounce" style={{ width: "64px", height: "64px", borderRadius: "50%", background: "oklch(0.96 0.04 145)", color: "oklch(0.55 0.16 145)", fontSize: "2rem" }}>
                🎉
              </div>
              <h3 className="fw-black text-dark mb-2" style={{ fontSize: "1.25rem" }}>
                {t("inventory.products.created")}
              </h3>
              <p className="text-muted-foreground small mb-4">
                {t("inventory.products.createdPrompt", { name: askMovementModal.item?.nome ?? "" })}
              </p>
              
              <div className="d-flex gap-3">
                <button
                  type="button"
                  className="btn py-3 px-4 rounded-xl fw-bold border-0 flex-grow-1"
                  style={{ background: "#e2e8f0", color: "#475569", cursor: 'pointer' }}
                  onClick={() => setAskMovementModal({ open: false, item: null })}
                >
                  {t("inventory.products.later")}
                </button>
                <button
                  type="button"
                  className="btn py-3 px-4 rounded-xl fw-bold text-white border-0 flex-grow-1 animate-pulse"
                  style={{ background: "var(--primary)", cursor: 'pointer' }}
                  onClick={() => {
                    const itemToMove = askMovementModal.item;
                    setAskMovementModal({ open: false, item: null });
                    setMovementModalConfig({
                      open: true,
                      item: itemToMove,
                      type: "in"
                    });
                  }}
                >
                  {t("inventory.products.now")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Quick Movement Modal ─── */}
      <QuickMovementModal
        isOpen={movementModalConfig.open}
        onClose={() => {
          setMovementModalConfig({ open: false, item: null, type: "in" });
          fetchItems(1);
        }}
        item={movementModalConfig.item}
        type={movementModalConfig.type}
      />
    </div>
  );
}
