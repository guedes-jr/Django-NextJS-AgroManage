"use client";

import { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Plus, Trash2, Package, Tag, Calendar, Banknote, Warehouse, Thermometer, Leaf, FileText, CheckCircle2, ChevronRight, Hash, AlertTriangle, RefreshCw, ArrowUp, ArrowDown, Clock, Activity } from "lucide-react";
import { useOrganizationLocale } from "@/lib/locale";

export type InventoryCategory =
  | "racao"
  | "nucleo"
  | "suplemento"
  | "semente"
  | "fertilizante"
  | "foliar"
  | "fertirrigacao"
  | "defensivo"
  | "corretivo"
  | "medicamento"
  | "vacina"
  | "medicamento_vacina"
  | "material"
  | "semen"
  | "outro";

type CustomCategory = {
  id: string;
  label: string;
  unidade: string;
};

interface InventoryFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  category?: InventoryCategory;
  onSave: (items: any[]) => Promise<void>;
  initialData?: any;
}



const CATEGORY_CONFIG: Record<InventoryCategory, { label: string; unidade: string; color: string }> = {
  racao:       { label: "Ração / Grão",    unidade: "kg",      color: "#f97316" },
  nucleo:      { label: "Suplementos",     unidade: "kg",      color: "#8b5cf6" },
  suplemento:  { label: "Suplemento Animal", unidade: "kg",    color: "#6366f1" },
  semente:     { label: "Sementes/mudas",  unidade: "saco",    color: "#22c55e" },
  fertilizante:{ label: "Adubos",          unidade: "kg",      color: "#84cc16" },
  foliar:      { label: "Foliares / Defensivos", unidade: "l", color: "#0ea5e9" },
  fertirrigacao:{ label: "Fertirrigação",   unidade: "l",       color: "#06b6d4" },
  defensivo:   { label: "Foliares / Defensivos", unidade: "l", color: "#0ea5e9" },
  corretivo:   { label: "Corretivo de Solo", unidade: "kg",    color: "#a16207" },
  medicamento: { label: "Medicamento",     unidade: "unidade", color: "#ef4444" },
  vacina:      { label: "Vacina",          unidade: "dose",    color: "#3b82f6" },
  medicamento_vacina: { label: "Medicamentos e Vacinas", unidade: "unidade", color: "#ef4444" },
  material:    { label: "Material",        unidade: "unidade", color: "#6b7280" },
  semen:       { label: "Sêmen / Doses",   unidade: "dose",    color: "#ec4899" },
  outro:       { label: "Outro",           unidade: "unidade", color: "#14b8a6" },
};

const UNIDADES = ["kg", "g", "l", "ml", "unidade", "dose", "saco", "caixa", "m", "m2"];
const ESPECIES = ["bovino", "suino", "ave", "ovino", "caprino", "equino", "multiplo", "outro"];
const LOCAIS = [
  { value: "deposito", label: "Depósito Geral" },
  { value: "camara_fria", label: "Câmara Fria" },
  { value: "silo", label: "Silo" },
  { value: "armario", label: "Armário / Farmácia" },
  { value: "tanque", label: "Tanque" },
  { value: "outro", label: "Outro" },
];

function emptyRow(category?: InventoryCategory) {
  const cfg = category ? CATEGORY_CONFIG[category] : CATEGORY_CONFIG.outro;
  return {
    id: Date.now() + Math.random(),
    nome: "", categoria: category || "outro",
    categorias: (category ? [category] : ["outro"]) as InventoryCategory[],
    categoria_personalizada: "",
    categoria_personalizada_id: "",
    unidade_medida: cfg?.unidade || "unidade",
    descricao: "", fabricante: "", especie_animal: "", segmento: "",
    tipo_semen: "convencional",
    estoque_minimo: "",
    custo_unitario: "", ultimo_custo: 0,
    local_armazenamento: "", nota_fiscal: "",
    observacao_lote: "",
    // Medicamento / Vacina
    principio_ativo: "", concentracao: "", via_aplicacao: "",
    carencia_dias: "", registro_mapa: "",
    exige_receituario: false, medicamento_controlado: false,
    temperatura_minima: "", temperatura_maxima: "",
    doses_por_embalagem: "", volume_por_dose: "",
    // Ração / Núcleo
    composicao: "", indicacao_uso: "", modo_uso: "", peso_embalagem: "",
    proteina_bruta: "" as string | number | null,
  };
}

type InventoryRow = ReturnType<typeof emptyRow>;

function InputField({ label, required, icon: Icon, children }: any) {
  return (
    <div className="login-input-group mb-0">
      <label className="login-label fw-semibold">
        {label} {required && <span className="text-danger">*</span>}
      </label>
      <div className="login-input-wrapper">
        {children}
        {Icon && <Icon className="login-input-icon text-muted-foreground" size={15} />}
      </div>
    </div>
  );
}

export function InventoryFormModal({ isOpen, onClose, category, onSave, initialData }: InventoryFormModalProps) {
  const { t } = useOrganizationLocale();
  const [rows, setRows] = useState([emptyRow(category)]);
  const [loading, setLoading] = useState(false);

  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([]);
  const [categoryDialogRowId, setCategoryDialogRowId] = useState<number | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryUnit, setNewCategoryUnit] = useState("unidade");
  const isEditing = Boolean(initialData?.item_id);

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setRows([{ 
          ...emptyRow(category || initialData.categoria), 
          ...initialData,
          id: Date.now() // Unique ID for the row
        }]);
      } else {
        setRows([emptyRow(category)]);
      }
    }
  }, [isOpen, category, initialData]);

  const addRow = () => setRows(r => [...r, emptyRow(category)]);
  const removeRow = (id: number) => rows.length > 1 && setRows(r => r.filter(x => x.id !== id));
  const update = (id: number, field: string, value: any) =>
    setRows(r => r.map(x => x.id === id ? { ...x, [field]: value } : x));
  const updateCategory = (id: number, nextCategory: InventoryCategory) => {
    const nextConfig = CATEGORY_CONFIG[nextCategory];
    setRows(r => r.map(x => x.id === id ? {
      ...x,
      categoria: nextCategory,
      categorias: [nextCategory],
      categoria_personalizada: "",
      categoria_personalizada_id: "",
      unidade_medida: nextConfig.unidade,
    } : x));
  };

  const updateCustomCategory = (id: number, customCategory: CustomCategory) => {
    setRows(r => r.map(x => x.id === id ? {
      ...x,
      categoria: "outro",
      categorias: x.categorias.includes("outro") ? x.categorias : [...x.categorias, "outro" as InventoryCategory],
      categoria_personalizada: customCategory.label,
      categoria_personalizada_id: customCategory.id,
      unidade_medida: customCategory.unidade,
    } : x));
  };

  const updateCategories = (id: number, selectedCategories: InventoryCategory[]) => {
    const categories: InventoryCategory[] = selectedCategories.length > 0 ? selectedCategories : ["outro"];
    const primaryCategory = categories[0];
    const nextConfig = CATEGORY_CONFIG[primaryCategory];
    setRows(r => r.map(x => x.id === id ? {
      ...x,
      categoria: primaryCategory,
      categorias: categories,
      categoria_personalizada: categories.includes("outro") ? x.categoria_personalizada : "",
      categoria_personalizada_id: categories.includes("outro") ? x.categoria_personalizada_id : "",
      unidade_medida: x.unidade_medida || nextConfig.unidade,
    } : x));
  };

  const categorySelectValue = (row: InventoryRow) => row.categorias || [row.categoria || "outro"];

  // One click marks or unmarks a category (no CTRL needed). Unmarking everything falls back to "outro".
  const toggleCategory = (row: InventoryRow, value: InventoryCategory) => {
    const current = categorySelectValue(row);
    updateCategories(row.id, current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  };

  const clearCustomCategory = (id: number) => {
    setRows(r => r.map(x => x.id === id ? { ...x, categoria_personalizada: "", categoria_personalizada_id: "" } : x));
  };

  const openCategoryDialog = (rowId: number) => {
    setCategoryDialogRowId(rowId);
    setNewCategoryName("");
    setNewCategoryUnit("unidade");
  };

  const closeCategoryDialog = () => {
    setCategoryDialogRowId(null);
    setNewCategoryName("");
    setNewCategoryUnit("unidade");
  };

  const handleCreateCategory = () => {
    const label = newCategoryName.trim();
    if (!label || categoryDialogRowId === null) return;

    const customCategory: CustomCategory = {
      id: `${Date.now()}-${label.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}`,
      label,
      unidade: newCategoryUnit,
    };

    setCustomCategories((current) => [...current, customCategory]);
    updateCustomCategory(categoryDialogRowId, customCategory);
    closeCategoryDialog();
  };



  const handleSubmit = async () => {
    setLoading(true);
    try {
      const payload = rows.map(row => {
        const categoriaPersonalizada = row.categoria_personalizada;
        return {
          ...row,
          categoria_personalizada: undefined,
          categoria_personalizada_id: undefined,
          descricao: row.descricao || (categoriaPersonalizada ? `Categoria personalizada: ${categoriaPersonalizada}` : row.descricao)
        };
      });
      await onSave(payload);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const cfg = category ? CATEGORY_CONFIG[category] : null;
  const categoryLabel = (value: InventoryCategory) => {
    const keys: Record<InventoryCategory, string> = {
      racao: "inventory.products.feed",
      nucleo: "inventory.products.supplements",
      suplemento: "inventory.products.animalSupplements",
      semente: "inventory.products.seeds",
      fertilizante: "inventory.products.fertilizers",
      foliar: "inventory.products.cropProtection",
      fertirrigacao: "inventory.products.fertigation",
      defensivo: "inventory.products.cropProtection",
      corretivo: "inventory.products.amendments",
      medicamento: "inventory.products.medicines",
      vacina: "inventory.products.medicines",
      medicamento_vacina: "inventory.products.medicines",
      material: "inventory.products.otherMaterials",
      semen: "inventory.products.semen",
      outro: "inventory.products.otherMaterials",
    };
    return t(keys[value] as Parameters<typeof t>[0]);
  };
  const categoryEntries = Object.entries(CATEGORY_CONFIG).filter(([value]) => {
    if (value === "foliar") return rows.some((row) => row.categoria === value || row.categorias.includes(value as InventoryCategory));
    if (!["medicamento", "vacina"].includes(value)) return true;
    return rows.some((row) => row.categoria === value || row.categorias.includes(value as InventoryCategory));
  });


  return (
    <>
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t("inventory.form.editProduct") : cfg ? `${t("inventory.form.register")} — ${categoryLabel(category!)}` : t("inventory.form.registerStockItem")}
      description={isEditing ? t("inventory.form.updateDescription") : t("inventory.form.createDescription")}
      maxWidth="max-w-6xl"
      footer={
        <div className="d-flex align-items-center justify-content-between w-100 p-3 bg-muted/5">
          <div className="d-flex align-items-center gap-2 text-muted-foreground fw-semibold small">
            <span className="badge bg-primary/10 text-primary px-3 py-1 rounded-pill">{rows.length}</span>
            <span>{t(rows.length === 1 ? "inventory.products.oneItem" : "inventory.products.manyItems")} {t("inventory.form.beingConfigured")}</span>
          </div>
          <div className="d-flex gap-2">
            <Button variant="outline-secondary" onClick={onClose} disabled={loading} className="rounded-xl">{t("inventory.form.cancel")}</Button>
            
            <Button onClick={handleSubmit} disabled={loading} style={{ background: "var(--primary)", color: "white" }} className="rounded-xl shadow-lg">
              {loading ? t("inventory.form.saving") : isEditing ? t("inventory.form.saveChanges") : t("inventory.form.finishRegistration")}
            </Button>
          </div>
        </div>
      }
    >
      <div className="p-0" style={{ background: "var(--background)", minHeight: "50vh" }}>


        <div className="p-3 p-md-5">
          <div className="d-flex flex-column gap-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${rows.length}`}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.2 }}
              >
                {rows.map((row, index) => (
                  <div
                    key={row.id}
                    className="dashboard-card p-3 p-md-4 mb-4"
                    style={{ border: "1px solid var(--border)", borderRadius: "0.75rem" }}
                  >
                    {/* Header item */}
                    <div className="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom border-border">
                      <div className="d-flex align-items-center gap-2">
                        <span className="badge bg-primary text-white rounded-circle p-0 d-flex align-items-center justify-content-center" style={{ width: 22, height: 22, fontSize: '0.7rem' }}>
                          {index + 1}
                        </span>
                        <h5 className="fw-black mb-0 text-uppercase small" style={{ letterSpacing: '0.05em' }}>
                          {cfg ? categoryLabel(category!) : t("inventory.form.stockItem")}
                        </h5>
                      </div>
                      <button
                        className={`btn btn-sm border-0 rounded-circle p-2 transition-colors ${rows.length === 1 ? "text-muted opacity-20" : "text-danger bg-danger/5 hover-bg-danger/10"}`}
                        onClick={() => removeRow(row.id as any)}
                        disabled={rows.length === 1}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    {/* Form Content */}
                      <div>
                        <p className="small fw-black text-muted-foreground text-uppercase mb-4" style={{ letterSpacing: "0.1em", fontSize: "0.6rem" }}>
                          <Package size={14} className="me-1" /> {t("inventory.form.basicInformation")}
                        </p>
                        <div className="row g-4">
                          <div className="col-12 col-md-6">
                            <InputField label={t("inventory.form.itemName")} required icon={Tag}>
                              <input type="text" className="login-input login-input-icon-left bg-transparent text-foreground"
                                placeholder={t("inventory.form.itemNamePlaceholder")} value={row.nome}
                                onChange={e => update(row.id as any, "nome", e.target.value)} />
                            </InputField>
                          </div>

                          {!category && (
                            <div className="col-12">
                              <fieldset className="login-input-group mb-0">
                                <legend className="login-label fw-semibold text-xs">
                                  {t("stock.category")} <span className="text-danger">*</span>
                                  <span className="fw-normal text-muted-foreground ms-2">{t("inventory.form.categoriesHint")}</span>
                                </legend>
                                <div className="inventory-category-picker">
                                  {categoryEntries.map(([v]) => {
                                    const checked = categorySelectValue(row).includes(v as InventoryCategory);
                                    return (
                                      <label key={v} className={`inventory-category-chip${checked ? " is-checked" : ""}`}>
                                        <input type="checkbox" checked={checked} onChange={() => toggleCategory(row, v as InventoryCategory)} />
                                        {checked && <Check size={14} aria-hidden="true" />}
                                        {categoryLabel(v as InventoryCategory)}
                                      </label>
                                    );
                                  })}
                                  {customCategories.map((item) => {
                                    const checked = row.categoria_personalizada_id === item.id;
                                    return (
                                      <label key={item.id} className={`inventory-category-chip is-custom${checked ? " is-checked" : ""}`}>
                                        <input type="checkbox" checked={checked} onChange={() => checked ? clearCustomCategory(row.id) : updateCustomCategory(row.id, item)} />
                                        {checked && <Check size={14} aria-hidden="true" />}
                                        {item.label}
                                      </label>
                                    );
                                  })}
                                  <button
                                    type="button"
                                    className="inventory-category-chip is-add"
                                    onClick={() => openCategoryDialog(row.id)}
                                  >
                                    <Plus size={14} aria-hidden="true" /> {t("inventory.form.addCategory")}
                                  </button>
                                </div>
                              </fieldset>
                            </div>
                          )}

                          <div className="col-12 col-md-3">
                            <div className="login-input-group mb-0">
                              <label className="login-label fw-semibold text-xs">{t("inventory.form.unit")} <span className="text-danger">*</span></label>
                              <select className="login-input bg-transparent text-foreground rounded-xl" style={{ paddingLeft: "1rem" }}
                                value={row.unidade_medida} onChange={e => update(row.id as any, "unidade_medida", e.target.value)}>
                                {UNIDADES.map(u => <option key={u} value={u}>{u.toUpperCase()}</option>)}
                              </select>
                            </div>
                          </div>
                          <div className="col-12 col-md-4">
                            <InputField label={t("inventory.form.manufacturer")}>
                              <input type="text" className="login-input bg-transparent text-foreground" style={{ paddingLeft: "1rem" }}
                                placeholder={t("inventory.form.manufacturer")} value={row.fabricante}
                                onChange={e => update(row.id as any, "fabricante", e.target.value)} />
                            </InputField>
                          </div>
                          <div className="col-12 col-md-4">
                            <div className="login-input-group mb-0">
                              <label className="login-label fw-semibold text-xs">{t("inventory.form.animalSpecies")}</label>
                              <select className="login-input bg-transparent text-foreground rounded-xl" style={{ paddingLeft: "1rem" }}
                                value={row.especie_animal} onChange={e => update(row.id as any, "especie_animal", e.target.value)}>
                                <option value="">{t("inventory.form.allOrNotApplicable")}</option>
                                {ESPECIES.map(e => <option key={e} value={e}>{t(`inventory.form.species.${e}` as Parameters<typeof t>[0])}</option>)}
                              </select>
                            </div>
                          </div>
                          <div className="col-12 col-md-4">
                            <div className="login-input-group mb-0">
                              <label className="login-label fw-semibold text-xs">{t("inventory.form.segment")}</label>
                              <select className="login-input bg-transparent text-foreground rounded-xl" style={{ paddingLeft: "1rem" }}
                                value={row.segmento ?? ""} onChange={e => update(Number(row.id), "segmento", e.target.value)}>
                                <option value="">{t("inventory.form.segmentGeneral")}</option>
                                <option value="suinos">{t("sidebar.swine")}</option>
                                <option value="gado-de-corte">{t("sidebar.beefCattle")}</option>
                                <option value="pecuaria-leiteira">{t("sidebar.dairy")}</option>
                              </select>
                            </div>
                          </div>
                          {(["racao", "nucleo", "suplemento"] as string[]).some(value => value === row.categoria || (row.categorias as string[]).includes(value)) && (
                            <div className="col-12 col-md-4">
                              <InputField label={t("inventory.form.crudeProtein")}>
                                <input type="number" min="0" max="999.99" step="0.01" inputMode="decimal" className="login-input bg-transparent text-foreground" style={{ paddingLeft: "1rem" }}
                                  placeholder={t("inventory.form.crudeProteinPlaceholder")} value={row.proteina_bruta ?? ""}
                                  onChange={e => update(Number(row.id), "proteina_bruta", e.target.value)} />
                              </InputField>
                              <small className="text-muted-foreground d-block mt-1" style={{ fontSize: "0.7rem" }}>{t("inventory.form.crudeProteinHelp")}</small>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-top">
                        <p className="small fw-black text-muted-foreground text-uppercase mb-4" style={{ letterSpacing: "0.1em", fontSize: "0.6rem" }}>
                          <Warehouse size={14} className="me-1" /> {t("inventory.form.initialStock")}
                        </p>
                        <div className="row g-4">

                          <div className="col-12 col-md-3">
                            <InputField label={t("inventory.products.minimum")} icon={AlertTriangle}>
                              <input type="number" step="0.01" className="login-input login-input-icon-left bg-transparent text-foreground"
                                placeholder={t("inventory.form.alertAt")} value={row.estoque_minimo}
                                onChange={e => update(row.id as any, "estoque_minimo", e.target.value)} />
                            </InputField>
                          </div>
                          <div className="col-12 col-md-6">
                            <div className="login-input-group mb-0">
                              <label className="login-label fw-semibold text-xs">{t("inventory.form.storageLocation")}</label>
                              <select className="login-input bg-transparent text-foreground rounded-xl" style={{ paddingLeft: "1rem" }}
                                value={row.local_armazenamento} onChange={e => update(row.id as any, "local_armazenamento", e.target.value)}>
                                <option value="">{t("inventory.form.select")}</option>
                                {LOCAIS.map(l => <option key={l.value} value={l.value}>{t(`inventory.form.storage.${l.value}` as Parameters<typeof t>[0])}</option>)}
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                ))}
              </motion.div>
            </AnimatePresence>
          </div>

          {!isEditing && (
            <button
              className="w-100 py-4 mt-2 rounded-2xl dashboard-card border-border d-flex align-items-center justify-content-center gap-2 hover-bg-muted transition-all text-primary fw-black shadow-sm"
              onClick={addRow}
              style={{ borderStyle: "dashed", backgroundColor: 'var(--muted-foreground-5)' }}
            >
              <Plus size={20} /> {t("inventory.form.addAnotherItem").toLocaleUpperCase()}
            </button>
          )}
        </div>
      </div>
    </Modal>

    <Modal
      isOpen={categoryDialogRowId !== null}
      onClose={closeCategoryDialog}
      title={t("inventory.form.addCategory")}
      description={t("inventory.form.addCategoryDescription")}
      maxWidth="max-w-md"
      footer={
        <div className="d-flex justify-content-end gap-2 w-100">
          <Button variant="outline-secondary" onClick={closeCategoryDialog}>{t("inventory.form.cancel")}</Button>
          <Button onClick={handleCreateCategory} disabled={!newCategoryName.trim()}>
            <Plus size={16} />
            {t("inventory.form.register")}
          </Button>
        </div>
      }
    >
      <div className="p-4">
        <div className="login-input-group mb-3">
          <label className="login-label fw-semibold">{t("inventory.form.categoryName")} <span className="text-danger">*</span></label>
          <input
            className="login-input bg-transparent text-foreground"
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
            placeholder={t("inventory.form.categoryNamePlaceholder")}
            style={{ paddingLeft: "1rem" }}
          />
        </div>
        <div className="login-input-group mb-0">
          <label className="login-label fw-semibold">{t("inventory.form.defaultUnit")}</label>
          <select
            className="login-input bg-transparent text-foreground rounded-xl"
            value={newCategoryUnit}
            onChange={(event) => setNewCategoryUnit(event.target.value)}
            style={{ paddingLeft: "1rem" }}
          >
            {UNIDADES.map(u => <option key={u} value={u}>{u.toUpperCase()}</option>)}
          </select>
        </div>
        <p className="text-muted-foreground small mb-0 mt-3">
          {t("inventory.form.customCategoryHelp")}
        </p>
      </div>
    </Modal>
    </>
  );
}
