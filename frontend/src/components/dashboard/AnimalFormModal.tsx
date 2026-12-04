"use client";
import { useOrganizationLocale } from "@/lib/locale";

import { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { Plus, Trash2, Tag, Calendar, Banknote, User, Activity, FileText, Warehouse, GitBranch, ChevronDown, Check, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface AnimalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: "bovinos" | "suinos" | "aves";
  farms: { id: string; name: string }[];
  onSave: (data: any[], farmId: string) => Promise<boolean>;
  initialData?: {
    categoria?: string;
    sexo?: string;
    isMatrixShortcut?: boolean;
    isSireShortcut?: boolean;
  };
}

export function AnimalFormModal({ isOpen, onClose, type, onSave, initialData, farms }: AnimalFormModalProps) {
  const { language, t } = useOrganizationLocale();
  const { showToast } = useToast();
  const [selectedFarm, setSelectedFarm] = useState("");
  const [saving, setSaving] = useState(false);
  const farmId = farms.some(farm => farm.id === selectedFarm) ? selectedFarm : farms[0]?.id ?? "";
  const [customBreeds, setCustomBreeds] = useState<Record<AnimalFormModalProps["type"], string[]>>({
    bovinos: [],
    suinos: [],
    aves: [],
  });
  const [addingBreedFor, setAddingBreedFor] = useState<number | null>(null);
  const [newBreed, setNewBreed] = useState("");
  const [rows, setRows] = useState([
    { 
      id: Date.now(), 
      numero: "", 
      nome: "", 
      categoria: initialData?.categoria || "", 
      sexo: initialData?.isSireShortcut ? "Macho" : (initialData?.isMatrixShortcut ? "Femea" : (initialData?.sexo || (type === "bovinos" ? "Macho" : "Misto"))), 
      origem: "Comprado", 
      raca: "", 
      nascimento: "", 
      dataCompra: "", 
      peso: "", 
      valor: "", 
      granjaOrigem: "",
      quantidade: "1",
      faseAtual: "",
      // Filiação
      sireName: "",
      damName: "",
    }
  ]);
  // Track which rows have filiation expanded
  const [showFiliation, setShowFiliation] = useState<Record<number, boolean>>({});

  // Update rows when modal opens with new initialData
  useEffect(() => {
    if (isOpen) {
      setRows([{ 
        id: Date.now(), 
        numero: "", 
        nome: "", 
        categoria: initialData?.categoria || "", 
        sexo: initialData?.isSireShortcut ? "Macho" : (initialData?.isMatrixShortcut ? "Femea" : (initialData?.sexo || (type === "bovinos" ? "Macho" : "Misto"))), 
        origem: "Comprado", 
        raca: "", 
        nascimento: "", 
        dataCompra: "", 
        peso: "", 
        valor: "", 
        granjaOrigem: "",
        quantidade: "1",
        faseAtual: getCategoryPhase(initialData?.categoria || ""),
        sireName: "",
        damName: "",
      }]);
      setShowFiliation({});
      setAddingBreedFor(null);
      setNewBreed("");
    }
  }, [isOpen, initialData, type]);

  // Mapeamento categoria → fase produtiva padrão
  const getCategoryPhase = (cat: string): string => {
    const map: Record<string, string> = {
      'Leitão': 'creche',
      'Terminação': 'engorda',
    };
    return map[cat] || '';
  };

  // Categorias reprodutivas: não precisam de fase produtiva
  const REPRO_CATEGORIES = ['Matríz', 'Matriz', 'Marrã', 'Cachaço', 'Reprodutor', 'Touro', 'Novilha', 'Vaca', 'Poedeira'];

  const isBatchCategory = (cat: string) => {
    return !REPRO_CATEGORIES.includes(cat) && cat !== '';
  };

  const FASE_PRODUTIVA_OPTIONS = [
    { value: 'creche', label: 'Creche (Leitão)' },
    { value: 'crescimento', label: t("poultryReproduction.growth") },
    { value: 'engorda', label: 'Engorda / Terminação' },
  ];


  const addRow = () => {
    setRows([...rows, { 
      id: Date.now(), 
      numero: "", 
      nome: "", 
      categoria: initialData?.categoria || "", 
      sexo: initialData?.isSireShortcut ? "Macho" : (initialData?.isMatrixShortcut ? "Femea" : (initialData?.sexo || (type === "bovinos" ? "Macho" : "Misto"))), 
      origem: "Comprado", 
      raca: "", 
      nascimento: "", 
      dataCompra: "", 
      peso: "", 
      valor: "", 
      granjaOrigem: "",
      quantidade: "1",
      faseAtual: getCategoryPhase(initialData?.categoria || ""),
      sireName: "",
      damName: "",
    }]);
  };

  const removeRow = (id: number) => {
    if (rows.length > 1) {
      setRows(rows.filter((r) => r.id !== id));
    }
  };

  const updateRow = (id: number, field: string, value: string) => {
    setRows(rows.map((r) => {
      if (r.id !== id) return r;
      const updated = { ...r, [field]: value };
      // Auto-preenche faseAtual ao mudar categoria
      if (field === 'categoria') {
        updated.faseAtual = getCategoryPhase(value);
      }
      return updated;
    }));
  };

  const handleSubmit = async () => {
    if (!farmId || saving) return;
    // Validate required fields
    const errors: string[] = [];
    
    rows.forEach((row, index) => {
      if (!row.numero || !row.numero.trim()) {
        errors.push(`Registro #${index + 1}: ${getNumberLabel(row.categoria)} é obrigatório`);
      }
      if (!row.categoria || !row.categoria.trim()) {
        errors.push(`Registro #${index + 1}: Categoria é obrigatória`);
      }
      if (!row.sexo || !row.sexo.trim()) {
        errors.push(`Registro #${index + 1}: Sexo é obrigatório`);
      }
      if (!row.origem || !row.origem.trim()) {
        errors.push(`Registro #${index + 1}: Origem é obrigatória`);
      }
      if (row.origem === "Comprado" && !row.dataCompra) {
        errors.push(`Registro #${index + 1}: Informe a data de compra. O custo aparecerá nesse período da dashboard.`);
      } else if (row.origem !== "Comprado" && !row.nascimento) {
        errors.push(`Registro #${index + 1}: Data de nascimento é obrigatória`);
      }
      // Fase 2: validar fase produtiva para lotes comprados não-reprodutivos
      if (
        type === 'suinos' &&
        row.origem === 'Comprado' &&
        isBatchCategory(row.categoria) &&
        !row.faseAtual
      ) {
        errors.push(`Registro #${index + 1}: Fase produtiva é obrigatória para lotes comprados`);
      }
    });

    if (errors.length > 0) {
      showToast(`Preencha os campos obrigatórios:\n${errors.join('\n')}`, "warning", 15000);
      return;
    }

    const payload = rows.map(r => ({ ...r, seguimento: type }));
    setSaving(true);
    try {
      if (!await onSave(payload, farmId)) return;
    } finally { setSaving(false); }
    onClose();
    setTimeout(() => {
      setRows([{ id: Date.now(), numero: "", nome: "", categoria: "", sexo: "", origem: "Comprado", raca: "", nascimento: "", dataCompra: "", peso: "", valor: "", granjaOrigem: "", quantidade: "1", faseAtual: "", sireName: "", damName: "" }]);
      setShowFiliation({});
    }, 300);
  };

  const typeConfig = {
    bovinos: {
      categorias: ["Bezerro", "Garrote", "Novilha", "Touro", "Matriz", "Vaca"],
      racas: ["Nelore", "Angus", "Brahman", "Hereford", "Senepol", "Brangus", "Girolando", "Holandês", "Mestiço"],
    },
    suinos: {
      categorias: ["Leitão", "Terminação", "Marrã", "Matriz", "Cachaço"],
      racas: ["Large White", "Landrace", "Duroc", "Pietrain", "Moura", "Wessex"],
    },
    aves: {
      categorias: ["Pinto", "Frango de Corte", "Poedeira", "Matriz"],
      racas: ["Cobb 500", "Ross 308", "Hubbard", "Hy-Line", "Lohmann", "Embrapa 051"],
    }
  };

  const currentConfig = typeConfig[type] || typeConfig.bovinos;
  const breedOptions = [...currentConfig.racas, ...customBreeds[type]];

  const addBreed = (rowId: number) => {
    const name = newBreed.trim();
    if (!name) {
      showToast("Informe o nome da raça ou linhagem.", "warning");
      return;
    }

    const existing = breedOptions.find((breed) => breed.toLocaleLowerCase(language) === name.toLocaleLowerCase(language));
    const selectedName = existing || name;
    if (!existing) {
      setCustomBreeds((current) => ({
        ...current,
        [type]: [...current[type], name],
      }));
    }
    updateRow(rowId, "raca", selectedName);
    setAddingBreedFor(null);
    setNewBreed("");
    showToast(existing ? "Raça selecionada." : "Raça adicionada à seleção.", "success");
  };

  const getNumberPlaceholder = (cat?: string) => {
    if (initialData?.isMatrixShortcut || initialData?.isSireShortcut) {
      if (type === "bovinos") return "Ex: 001";
      return "Ex: BR-123";
    }
    if (type === "bovinos") return "Ex: 001";
    if (type === "suinos") {
      if (cat === "Matriz" || cat === "Cachaço" || cat === "Marrã") return "Ex: BR-123";
      return "Ex: 14-A";
    }
    return "Ex: G1";
  }
  const getNumberLabel = (cat?: string) => {
    if (initialData?.isMatrixShortcut || initialData?.isSireShortcut) return "Brinco (Nº)";
    if (type === "bovinos") return "Brinco (Nº)";
    if (type === "suinos") {
      if (cat === "Matriz" || cat === "Cachaço" || cat === "Marrã") return "Brinco (Nº)";
      return "Lote (Nº)";
    }
    return "Galpão (Nº)";
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => { if (!saving) onClose(); }}
      title="Cadastrar Animais"
      description="Preencha as características e adicione ao seu rebanho."
      maxWidth="max-w-6xl"
      footer={
        <>
          <div className="d-flex align-items-center gap-2 text-muted-foreground fw-semibold small">
            <span className="badge bg-primary/10 text-primary px-3 py-1 rounded-pill">{rows.length}</span>
            <span>registros.</span>
          </div>
          <div className="d-flex flex-column flex-md-row gap-2 w-100 w-md-auto">
            <Button variant="outline-secondary" onClick={onClose} disabled={saving} className="px-4 border-border bg-background hover-bg-muted fw-semibold w-100 w-md-auto order-2 order-md-1">

              {t("cattle.form.cancel")}
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={saving || !farmId} className="px-5 fw-bold shadow-sm w-100 w-md-auto order-1 order-md-2" style={{ background: "var(--primary)", color: "white" }}>
              Salvar Registros
            </Button>
          </div>
        </>
      }
    >
      <div className="p-3 p-md-5" style={{ background: "var(--background)", minHeight: "50vh" }}>
        <label className="d-block mb-3">
          {t("dairy.home.farm")}
          <select className="form-select form-select-sm" value={farmId} disabled={saving || !farms.length} onChange={event => setSelectedFarm(event.target.value)}>
            {!farms.length && <option value="">{t("dairy.worksheet.chooseFarm")}</option>}
            {farms.map(farm => <option key={farm.id} value={farm.id}>{farm.name}</option>)}
          </select>
        </label>
        
        <div className="d-flex flex-column gap-5 mb-4">
          <AnimatePresence initial={false}>
            {rows.map((row, index) => (
              <motion.div 
                key={row.id} 
                initial={{ opacity: 0, height: 0, scale: 0.95 }}
                animate={{ opacity: 1, height: "auto", scale: 1 }}
                exit={{ opacity: 0, height: 0, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="dashboard-card overflow-hidden shadow-sm position-relative p-3 p-md-4" 
                style={{ border: "1px solid var(--border)", borderRadius: "0.75rem", background: "var(--background)" }}
              >
                <div className="d-flex justify-content-between align-items-center mb-4 pb-3 border-bottom border-border">
                   <h5 className="fw-bold mb-0" style={{ color: "var(--foreground)", fontSize: "1.1rem" }}>
                     <span className="text-primary me-2">#{index + 1}</span> Registro
                   </h5>
                   <button 
                     className={`btn btn-sm d-flex align-items-center justify-content-center p-2 rounded transition-colors ${rows.length === 1 ? 'text-muted-foreground bg-muted cursor-not-allowed border-0' : 'text-danger bg-danger/10 hover-bg-danger hover-text-white border-0'}`}
                     onClick={() => removeRow(row.id)}
                     disabled={rows.length === 1}
                     title="Remover este registro"
                   >
                     <Trash2 size={16} />
                   </button>
                </div>

                <div className="row g-4">
                  {/* Linha 1 */}
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label fw-bold">{getNumberLabel(row.categoria)} <span className="text-danger">*</span></label>
                        <div className="login-input-wrapper">
                          <input type="text" className="login-input login-input-icon-left text-foreground" placeholder={getNumberPlaceholder(row.categoria)} value={row.numero} onChange={(e) => updateRow(row.id, "numero", e.target.value)} />
                          <Tag className="login-input-icon text-muted-foreground" size={16} />
                        </div>
                     </div>
                  </div>
                  {!initialData?.isMatrixShortcut && !initialData?.isSireShortcut && (
                    <div className="col-12 col-md-3">
                       <div className="login-input-group mb-0">
                          <label className="login-label fw-bold">Qtd. de Animais <span className="text-danger">*</span></label>
                          <div className="login-input-wrapper">
                            <input type="number" min="1" className="login-input text-foreground" style={{ paddingLeft: "1rem" }} placeholder="1" value={row.quantidade} onChange={(e) => updateRow(row.id, "quantidade", e.target.value)} />
                          </div>
                       </div>
                    </div>
                  )}
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label">Linhagem/Raça</label>
                        <div className="d-flex gap-2 align-items-stretch">
                          <select className="login-input text-foreground flex-grow-1" style={{ paddingLeft: "1rem", minWidth: 0 }} value={row.raca} onChange={(e) => updateRow(row.id, "raca", e.target.value)}>
                            <option value="">{t("plantations.detail.notProvided")}</option>
                            {breedOptions.map(r => <option key={r} value={r}>{r}</option>)}
                          </select>
                          <button
                            type="button"
                            className="btn btn-outline-success d-flex align-items-center justify-content-center"
                            style={{ width: 46, flex: "0 0 46px" }}
                            onClick={() => {
                              setAddingBreedFor(row.id);
                              setNewBreed("");
                            }}
                            title="Cadastrar nova raça ou linhagem"
                            aria-label="Cadastrar nova raça ou linhagem"
                          >
                            <Plus size={20} />
                          </button>
                        </div>
                        {addingBreedFor === row.id && (
                          <div className="d-flex gap-2 mt-2">
                            <input
                              autoFocus
                              className="login-input text-foreground flex-grow-1"
                              style={{ paddingLeft: "1rem", minWidth: 0 }}
                              placeholder="Nome da nova raça"
                              value={newBreed}
                              onChange={(event) => setNewBreed(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  addBreed(row.id);
                                }
                                if (event.key === "Escape") setAddingBreedFor(null);
                              }}
                            />
                            <button type="button" className="btn btn-success px-3" onClick={() => addBreed(row.id)} title="Adicionar raça" aria-label="Adicionar raça">
                              <Check size={18} />
                            </button>
                            <button type="button" className="btn btn-outline-secondary px-3" onClick={() => setAddingBreedFor(null)} title={t("cattle.form.cancel")} aria-label="Cancelar cadastro da raça">
                              <X size={18} />
                            </button>
                          </div>
                        )}
                     </div>
                  </div>
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label fw-bold">{t("lotReport.category")} <span className="text-danger">*</span></label>
                        <select className="login-input text-foreground" style={{ paddingLeft: "1rem" }} value={row.categoria} onChange={(e) => updateRow(row.id, "categoria", e.target.value)}>
                          <option value="">{t("reproduction.select")}</option>
                          {currentConfig.categorias.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                     </div>
                  </div>
                  {!initialData?.isMatrixShortcut && !initialData?.isSireShortcut && (
                    <div className="col-12 col-md-3">
                       <div className="login-input-group mb-0">
                          <label className="login-label fw-bold">{t("workspace.sex")} <span className="text-danger">*</span></label>
                          <select className="login-input text-foreground" style={{ paddingLeft: "1rem" }} value={row.sexo} onChange={(e) => updateRow(row.id, "sexo", e.target.value)}>
                            <option value="Macho">{t("workspace.male")}</option>
                            <option value="Femea">{t("workspace.female")}</option>
                            <option value="Misto">Misto</option>
                          </select>
                       </div>
                    </div>
                  )}

                  {/* Linha 2 */}
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label fw-bold">{t("animalDetail.origin")} <span className="text-danger">*</span></label>
                        <select className="login-input text-foreground" style={{ paddingLeft: "1rem" }} value={row.origem} onChange={(e) => updateRow(row.id, "origem", e.target.value)}>
                          <option value="Comprado">Comprado</option>
                          <option value="Nascido">Nascido</option>
                          <option value="Doado">Doado</option>
                        </select>
                     </div>
                  </div>

                  {/* Fase 2: Campo de Fase Produtiva — apenas suínos, origem Comprado, categoria não-reprodutiva */}
                  <AnimatePresence>
                    {type === 'suinos' && row.origem === 'Comprado' && isBatchCategory(row.categoria) && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25 }}
                        className="col-12 col-md-3"
                        style={{ overflow: 'hidden' }}
                      >
                        <div className="login-input-group mb-0">
                          <label className="login-label fw-bold" style={{ color: 'var(--primary)' }}>
                            Fase Produtiva <span className="text-danger">*</span>
                          </label>
                          <div
                            className="rounded-2 p-1"
                            style={{
                              background: 'color-mix(in srgb, var(--primary), transparent 93%)',
                              border: '1px solid color-mix(in srgb, var(--primary), transparent 65%)',
                            }}
                          >
                            <select
                              className="login-input bg-transparent text-foreground fw-semibold border-0 shadow-none"
                              style={{ paddingLeft: '0.75rem', outline: 'none' }}
                              value={row.faseAtual}
                              onChange={(e) => updateRow(row.id, 'faseAtual', e.target.value)}
                            >
                              <option value="">Selecione a fase...</option>
                              {FASE_PRODUTIVA_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                          </div>
                          <span className="small mt-1 d-block" style={{ color: 'var(--primary)', opacity: 0.8 }}>
                            O lote será direcionado automaticamente para esta aba.
                          </span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label">Nome (Alternativo)</label>
                        <div className="login-input-wrapper">
                          <input type="text" className="login-input login-input-icon-left text-foreground" placeholder={t("structure.machines.identification")} value={row.nome} onChange={(e) => updateRow(row.id, "nome", e.target.value)} />
                          <FileText className="login-input-icon text-muted-foreground" size={16} />
                        </div>
                     </div>
                  </div>
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label">Nascimento / Eclosão</label>
                        <div className="login-input-wrapper">
                          <input type="date" className="login-input login-input-icon-left text-muted-foreground" value={row.nascimento} onChange={(e) => updateRow(row.id, "nascimento", e.target.value)} />
                          <Calendar className="login-input-icon text-muted-foreground" size={16} />
                        </div>
                     </div>
                  </div>
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label">Data de Compra{row.origem === "Comprado" ? " *" : ""}</label>
                        <div className="login-input-wrapper">
                          <input type="date" className={`login-input login-input-icon-left transition-colors ${row.origem !== 'Comprado' ? 'bg-muted opacity-50 cursor-not-allowed' : 'text-muted-foreground'}`} disabled={row.origem !== 'Comprado'} value={row.dataCompra} onChange={(e) => updateRow(row.id, "dataCompra", e.target.value)} />
                          <Calendar className={`login-input-icon ${row.origem !== 'Comprado' ? 'text-muted-foreground opacity-50' : 'text-muted-foreground'}`} size={16} />
                        </div>
                        {row.origem === "Comprado" && <small className="text-muted-foreground">O valor será contabilizado na dashboard no período desta compra.</small>}
                     </div>
                  </div>

                  {/* Linha 3 */}
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label">{t("swine.averageWeight")}</label>
                        <div className="login-input-wrapper">
                          <input type="number" step="0.1" className="login-input pe-5 text-foreground" style={{ paddingLeft: "1rem" }} placeholder="0.0" value={row.peso} onChange={(e) => updateRow(row.id, "peso", e.target.value)} />
                          <span className="position-absolute end-0 top-50 translate-middle-y pe-3 small text-muted-foreground fw-bold pe-none">kg</span>
                        </div>
                     </div>
                  </div>
                  <div className="col-12 col-md-3">
                     <div className="login-input-group mb-0">
                        <label className="login-label">Valor Unitário (R$)</label>
                        <div className="login-input-wrapper">
                          <input type="number" step="0.01" className={`login-input ps-5 transition-colors ${row.origem !== 'Comprado' ? 'bg-muted opacity-50 cursor-not-allowed' : 'text-foreground'}`} placeholder="0.00" disabled={row.origem !== 'Comprado'} value={row.valor} onChange={(e) => updateRow(row.id, "valor", e.target.value)} />
                          <span className="position-absolute start-0 top-50 translate-middle-y ps-3 small text-muted-foreground fw-bold pe-none">R$</span>
                        </div>
                     </div>
                  </div>
                  
                  <AnimatePresence>
                    {row.origem === 'Comprado' && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="col-12 col-md-6" style={{ overflow: 'hidden' }}>
                         <div className="login-input-group mb-0">
                            <label className="login-label text-primary fw-bold">Granja Origem (Fornecedor)</label>
                            <div className="login-input-wrapper">
                              <input type="text" className="login-input login-input-icon-left text-foreground border-primary/30" placeholder="Nome da propriedade ou fornecedor..." value={row.granjaOrigem} onChange={(e) => updateRow(row.id, "granjaOrigem", e.target.value)} />
                              <Warehouse size={16} className="login-input-icon text-primary" />
                            </div>
                         </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* — Filiação (colapsável) — */}
                  <div className="col-12">
                    <button
                      type="button"
                      onClick={() => setShowFiliation(prev => ({ ...prev, [row.id]: !prev[row.id] }))}
                      className="d-flex align-items-center gap-2 btn btn-sm border-0 px-0 fw-semibold"
                      style={{
                        color: showFiliation[row.id] ? 'var(--primary)' : 'var(--muted-foreground)',
                        background: 'transparent',
                        fontSize: '0.82rem',
                        transition: 'color 0.2s',
                      }}
                    >
                      <GitBranch size={14} />
                      {showFiliation[row.id] ? 'Ocultar Filiação' : '+ Adicionar Filiação (Pai / Mãe)'}
                      <ChevronDown
                        size={14}
                        style={{
                          transform: showFiliation[row.id] ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.25s',
                        }}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {showFiliation[row.id] && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.25 }}
                          style={{ overflow: 'hidden' }}
                        >
                          <div
                            className="mt-3 p-3 rounded-3"
                            style={{
                              background: 'color-mix(in srgb, var(--primary), transparent 94%)',
                              border: '1px dashed color-mix(in srgb, var(--primary), transparent 60%)',
                            }}
                          >
                            <p className="small fw-semibold mb-3 d-flex align-items-center gap-2" style={{ color: 'var(--primary)' }}>
                              <GitBranch size={13} /> Filiação do Animal
                              <span className="fw-normal text-muted-foreground ms-1">(opcional)</span>
                            </p>
                            <div className="row g-3">
                              <div className="col-12 col-md-6">
                                <div className="login-input-group mb-0">
                                  <label className="login-label">Pai (Reprodutor)</label>
                                  <div className="login-input-wrapper">
                                    <input
                                      type="text"
                                      className="login-input login-input-icon-left text-foreground"
                                      placeholder="Brinco ou registro do pai..."
                                      value={row.sireName}
                                      onChange={(e) => updateRow(row.id, "sireName", e.target.value)}
                                    />
                                    <User size={14} className="login-input-icon text-muted-foreground" />
                                  </div>
                                  <span className="small text-muted-foreground mt-1 d-block">Se o reprodutor estiver cadastrado, o vínculo será feito automaticamente pelo brinco.</span>
                                </div>
                              </div>
                              <div className="col-12 col-md-6">
                                <div className="login-input-group mb-0">
                                  <label className="login-label">Mãe</label>
                                  <div className="login-input-wrapper">
                                    <input
                                      type="text"
                                      className="login-input login-input-icon-left text-foreground"
                                      placeholder="Brinco ou registro da mãe..."
                                      value={row.damName}
                                      onChange={(e) => updateRow(row.id, "damName", e.target.value)}
                                    />
                                    <User size={14} className="login-input-icon text-muted-foreground" />
                                  </div>
                                  <span className="small text-muted-foreground mt-1 d-block">Se a matriz estiver cadastrada, o vínculo será feito automaticamente pelo brinco.</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <button 
          className="w-100 py-3 mt-2 rounded dashboard-card border-border d-flex align-items-center justify-content-center gap-2 hover-bg-muted transition-all text-primary fw-bold shadow-sm"
          onClick={addRow}
          style={{ borderStyle: "dashed" }}
        >
          <Plus size={18} /> Adicionar Novo Registro ao Lote
        </button>
        
      </div>
    </Modal>
  );
}
