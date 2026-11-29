import apiClient from "./api";

export const getReproductionDashboard = async (species: string, includeAllAlerts = false) => {
  const response = await apiClient.get(`/livestock/dashboard/reproduction/?species=${species}`, { params: includeAllAlerts ? { include_all_alerts: true } : undefined });
  return response.data;
};

export const acknowledgeOperationalAlert = async (alertKey: string, alertText: string, species = "suinos") => {
  const response = await apiClient.post("/livestock/dashboard/reproduction/acknowledge-alert/", {
    alert_key: alertKey,
    alert_text: alertText,
  }, {params: {species}});
  return response.data;
};

export const getMarras = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/marras/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const getMatrizes = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/matrizes/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const getGestacoes = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/gestacoes/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const getMaternidades = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/maternidades/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const getAguardandoCobertura = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/aguardando-cobertura/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const getCreches = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/creches/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const getCrescimentos = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/crescimentos/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const getEngordas = async (species: string, page = 1, pageSize = 50) => {
  const response = await apiClient.get(`/livestock/engordas/?species=${species}&page=${page}&page_size=${pageSize}`);
  return response.data;
};

export const registerMating = async (animalId: string, data: any) => {
  const response = await apiClient.post(`/livestock/animals/${animalId}/register-mating/`, data);
  return response.data;
};

export const createAnimal = async (data: any) => {
  const response = await apiClient.post("/livestock/animals/", data);
  return response.data;
};

export const createMating = async (data: any) => {
  const identifier = String(data.female_identifier || "").trim();
  const { data: animals } = await apiClient.get(`/livestock/animals/?identifier=${encodeURIComponent(identifier)}`);
  const animalList = animals.results || animals;
  // Only the animal whose ear tag matches exactly; never "the first of the list".
  const matches = Array.isArray(animalList) ? animalList.filter((row: { identifier?: string }) => String(row.identifier || "").trim().toLowerCase() === identifier.toLowerCase()) : [];
  if (matches.length !== 1) throw new Error(matches.length ? "Mais de um animal com este brinco. Use a ficha do animal." : "Animal não encontrado");
  const animal = matches[0];
  const response = await apiClient.post(`/livestock/animals/${animal.id}/register-mating/`, {
    mating_date: data.mating_date,
    mating_type: data.mating_type,
    sire_info: data.sire_info || "",
    ...(data.sire_id ? { sire_id: data.sire_id } : {}),
    reproductive_vaccine_item: data.reproductive_vaccine_item || null,
    reproductive_vaccine_days: data.reproductive_vaccine_days || null,
  });
  return response.data;
};

export const getReproducers = async (species: string): Promise<{ id: number; identifier: string; name: string; category: string }[]> => {
  const response = await apiClient.get(`/livestock/animals/reproducers/?species=${species}`);
  return response.data;
};

export const createPregnancy = async (data: any) => {
  const response = await apiClient.post("/livestock/pregnancies/", data);
  return response.data;
};

export const createBirth = async (data: any) => {
  const response = await apiClient.post("/livestock/births/", data);
  return response.data;
};

export const weanBirth = async (birthId: number | string, data: any) => {
  const response = await apiClient.post(`/livestock/births/${birthId}/desmamar/`, data);
  return response.data;
};

export const createLitter = async (data: any) => {
  const response = await apiClient.post("/livestock/litters/", data);
  return response.data;
};

export const createAnimalBatch = async (data: any) => {
  const response = await apiClient.post("/livestock/batches/", data);
  return response.data;
};

export const updateAnimalBatch = async (id: number, data: any) => {
  const response = await apiClient.patch(`/livestock/batches/${id}/`, data);
  return response.data;
};

export const registerBatchMortality = async (id: number | string, data: { quantidade: number; data: string; causa: string; observacao?: string }) => {
  const response = await apiClient.post(`/livestock/batches/${id}/registrar-mortalidade/`, data);
  return response.data;
};

export const updateAnimal = async (id: number, data: any) => {
  const response = await apiClient.patch(`/livestock/animals/${id}/`, data);
  return response.data;
};

export const updatePregnancy = async (id: number, data: any) => {
  const response = await apiClient.patch(`/livestock/pregnancies/${id}/`, data);
  return response.data;
};

export const updateLitter = async (id: number, data: any) => {
  const response = await apiClient.patch(`/livestock/litters/${id}/`, data);
  return response.data;
};

export const batchWean = async (birthIds: number[], weanedQuantity?: number) => {
  const response = await apiClient.post("/livestock/births/batch_wean/", { birth_ids: birthIds, weaned_quantity: weanedQuantity });
  return response.data;
};

export const registerWeight = async (animalId: number | string, data: { weight_kg: number; weighing_date?: string; notes?: string }) => {
  const response = await apiClient.post(`/livestock/animals/${animalId}/register-weight/`, data);
  return response.data;
};

export const registerBatchWeight = async (batchId: number | string, data: { weight_kg: number; weighing_date?: string; notes?: string }) => {
  const response = await apiClient.post(`/livestock/batches/${batchId}/register-weight/`, data);
  return response.data;
};

export const getReprodutores = async (species = "suinos") => {
  const response = await apiClient.get(`/livestock/reprodutores/?species=${species}`);
  return response.data;
};

export type SemenComponentStockItem = {
  id: string;
  nome: string;
  unidade_medida?: string;
  unidade_display?: string;
  estoque_atual?: number | string;
};

export const listSemenComponentStock = async (signal?: AbortSignal) => {
  const { data } = await apiClient.get<SemenComponentStockItem[]>("/inventory/items/all_items/", {
    params: { categoria: "semen" },
    signal,
  });
  return data;
};

export type SemenCollectionPayload = {
  animal: string; collection_date: string; volume_ml: string; responsible: string; diluted: boolean;
  doses_produced: number; notes?: string; components: { item: string; quantity: string; unit: string }[];
};

export const registerSemenCollection = async (data: SemenCollectionPayload) => {
  const response = await apiClient.post("/livestock/semen-collections/", data);
  return response.data;
};

export const registerVaccination = async (animalId: number | string, data: { vaccine_name?: string; vaccine_item_id?: string; application_date?: string; dose_type?: string; dosage_ml?: number; notes?: string }) => {
  const response = await apiClient.post(`/livestock/animals/${animalId}/register-vaccination/`, data);
  return response.data;
};

export const registerBatchVaccination = async (batchId: number | string, data: { vaccine_name?: string; vaccine_item_id: string; application_date?: string; dose_type?: string; dosage_ml?: number; notes?: string }) => {
  const response = await apiClient.post(`/livestock/batches/${batchId}/registrar-vacinacao/`, data);
  return response.data;
};

export const fetchVaccines = async (): Promise<any[]> => {
  const { data } = await apiClient.get("/inventory/items/all_items/", { params: { categoria: "vacina" } });
  return data || [];
};

export const diagnosePregnancy = async (animalId: number | string, result: 'positive' | 'negative', diagnosisDate?: string) => {
  const response = await apiClient.post(`/livestock/animals/${animalId}/diagnose-pregnancy/`, { result, diagnosis_date: diagnosisDate });
  return response.data;
};

export const promoteToMating = async (animalId: number | string) => {
  const response = await apiClient.patch(`/livestock/animals/${animalId}/`, { reproductive_status: 'pronta' });
  return response.data;
};

export const discardAnimal = async (animalId: number | string, data: { data_descarte: string; motivo: string; peso?: number; valor_venda?: number; tipo_descarte: string; observacao?: string }) => {
  const response = await apiClient.post(`/livestock/animals/${animalId}/descartar-matriz/`, data);
  return response.data;
};

export const registerLoss = async (pregnancyId: number | string, data: any) => {
  const response = await apiClient.post(`/livestock/pregnancies/${pregnancyId}/registrar-perda/`, data);
  return response.data;
};

export const registerMortality = async (birthId: number | string, data: any) => {
  const response = await apiClient.post(`/livestock/births/${birthId}/registrar-mortalidade/`, data);
  return response.data;
};

export const registerProcedure = async (birthId: number | string, data: any) => {
  const response = await apiClient.post(`/livestock/births/${birthId}/registrar-procedimento/`, data);
  return response.data;
};

export const fetchAnimalDetails = async (id: string | number) => {
  try {
    const response = await apiClient.get(`/livestock/animals/${id}/`);
    return response.data;
  } catch {
    const response = await apiClient.get(`/livestock/batches/${id}/animal-detail/`);
    return response.data;
  }
};

export const fetchAnimalHistory = async (id: string | number) => {
  try {
    const response = await apiClient.get(`/livestock/animals/${id}/full-history/`);
    return response.data;
  } catch {
    const response = await apiClient.get(`/livestock/batches/${id}/animal-history/`);
    return response.data;
  }
};

export const registerHeat = async (
  animalId: string | number,
  data: { heat_date: string; notes?: string }
) => {
  const response = await apiClient.post(
    `/livestock/animals/${animalId}/register-heat/`,
    data
  );
  return response.data;
};

export const getHeatHistory = async (animalId: string | number) => {
  const response = await apiClient.get(
    `/livestock/animals/${animalId}/heat-history/`
  );
  return response.data;
};

export const mergeBatches = async (data: {
  batch_ids: (string | number)[];
  new_batch_code: string;
  entry_date: string;
  quantity?: number;
  avg_weight_kg?: number;
  notes?: string;
}) => {
  const response = await apiClient.post("/livestock/batches/merge_batches/", data);
  return response.data;
};

export const registerLitterMedication = async (
  birthId: string | number,
  data: {
    medicamento: string;
    dosagem?: string;
    data_aplicacao: string;
    motivo?: string;
    responsavel?: string;
    notes?: string;
  }
) => {
  const response = await apiClient.post(
    `/livestock/births/${birthId}/registrar-procedimento/`,
    { tipo: "APLICACAO_MEDICAMENTO", data: data.data_aplicacao, ...data }
  );
  return response.data;
};

export const transferLeitoes = async (
  birthId: string | number,
  data: {
    quantidade: number;
    destino_birth_id: string;
    data: string;
    observacao?: string;
  }
) => {
  const response = await apiClient.post(
    `/livestock/births/${birthId}/registrar-procedimento/`,
    { tipo: "TRANSFERENCIA_LEITAO", ...data }
  );
  return response.data;
};

/**
 * Transfere um lote para uma nova fase produtiva, consolidando os dados finais
 * da fase anterior (quantidade de saída, peso médio de saída, data da transição).
 * Isso congela os dados da fase antiga no histórico conforme a regra de transição consolidada.
 */
export const changeBatchPhase = async (
  batchId: string | number,
  data: {
    new_phase: "creche" | "crescimento" | "engorda" | "gestacao_maternidade" | "reproducao" | "aguardando_cobertura" | "outro";
    exit_weight_kg?: number;
    exit_quantity?: number;
    exit_date?: string; // YYYY-MM-DD, default = hoje
    notes?: string;
  }
) => {
  const response = await apiClient.post(
    `/livestock/batches/${batchId}/change-phase/`,
    data
  );
  return response.data;
};


export type SemenSaleCommand = {
  request_key: string; collection: string; expected_balance: number; quantity: number;
  price: string; buyer: string; date: string; due_date: string;
};
type SemenSaleReceipt = {
  reference: string; lot: string; buyer: string; amount: string; date: string; quantity: number; remaining: number;
};
export type SemenSaleBook = {
  today: string;
  lots: { collection: string; lot: string; breeder: string; farm: string; balance: number; date: string }[];
  sales: SemenSaleReceipt[];
};
export const listSemenSales = async (signal?: AbortSignal) =>
  (await apiClient.get<SemenSaleBook>("/livestock/semen-sales/", { signal })).data;
export const sellSemenDoses = async (command: SemenSaleCommand) =>
  (await apiClient.post<SemenSaleReceipt>("/livestock/semen-sales/", command)).data;
