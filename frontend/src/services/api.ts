/**
 * Axios API client with JWT interceptors.
 * Handles token refresh and error normalization.
 */
import axios, { AxiosError, AxiosHeaders, CanceledError, InternalAxiosRequestConfig } from "axios";
import { AuthTokens, ApiError } from "@/types";
import { matchesDairyOutboxUser } from "./dairyOutboxScope";
import { pwaReadKey, readPwaRead, storePwaRead } from "./pwaOfflineRead";

declare module "axios" {
  interface AxiosRequestConfig {
    dairyQueueScope?: string;
    pwaReadCacheKey?: string;
  }
}

const computeBaseUrl = (): string => {
  const envUrl = process.env.NEXT_PUBLIC_API_URL || "/api/v1";
  return envUrl.endsWith("/") ? envUrl : envUrl + "/";
};

const BASE_URL = computeBaseUrl();

// In-memory request metadata; providers remain the source of the active language.
let requestLanguage = "pt-BR";
export const setApiLanguage = (language: string) => {
  if (["pt-BR", "en", "es", "pt-PT"].includes(language)) requestLanguage = language;
};

let organizationOperatorMode = false;
export const setOrganizationOperatorMode = (enabled: boolean) => {
  organizationOperatorMode = enabled;
};

// Operational forms share computed price fields with managerial forms. Prices
// come from the server's inventory data when an operator records an operation.
const operationalPayload = (data: unknown): unknown => {
  if (Array.isArray(data)) return data.map(operationalPayload);
  if (data && typeof data === "object" && !(data instanceof FormData)) {
    return Object.fromEntries(Object.entries(data).filter(([key]) =>
      !/(cost|price|revenue|expense|profit|margin|salary|payment|transaction|valor|preco|custo|lucro|receita|despesa|hourly_rate|daily_rate|purchase_value|sale_value|investment|kwh_value)/i.test(key)
    ).map(([key, value]) => [key, operationalPayload(value)]));
  }
  return data;
};

const loginPath = (): string =>
  window.location.pathname.startsWith("/afiliados") ? "/afiliados/login" : "/login";

export const getMediaUrl = (path: string) => {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  if (path.startsWith("/media/")) return path;
  if (path.startsWith("avatars/")) return `/media/${path}`;
  return `/media/${path}`;
};

if (process.env.NODE_ENV === "development") {
  console.log(`[API] Initialized with BASE_URL: ${BASE_URL}`);
}

export const apiClient = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
    "Accept": "application/json",
  },
  timeout: 15000,
});

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    let access: string | null = null;
    config.headers.set("Accept-Language", requestLanguage);

    const queuedRegistration = config.dairyQueueScope && config.headers.has("Idempotency-Key");
    if (organizationOperatorMode && !queuedRegistration && /\/(crops|livestock|inventory)\//.test(config.url || "") && ["post", "patch", "put"].includes(config.method || "")) {
      config.data = operationalPayload(config.data);
    }

    if (typeof window !== "undefined") {
      if ((config.method || "get").toLowerCase() === "get") {
        config.pwaReadCacheKey = pwaReadKey(localStorage, apiClient.getUri(config)) ?? undefined;
      }
      if (config.dairyQueueScope && !matchesDairyOutboxUser(localStorage, config.dairyQueueScope)) {
        throw new CanceledError("The workspace session changed.");
      }
      access = localStorage.getItem("support_access_token") || localStorage.getItem("access_token");

      const isPublicRoute = 
        config.url?.startsWith("/public/") ||
        config.url?.includes("/auth/login") || 
        config.url?.includes("/auth/google") ||
        config.url?.includes("/auth/register") || 
        config.url?.includes("/auth/password-recovery") ||
        config.url?.includes("/auth/token/refresh");
      const isAffiliatePortalLogin = config.url?.includes("/affiliates/auth/login");

      if (isPublicRoute || isAffiliatePortalLogin) {
        config.headers.delete("Authorization");
      }

      if (access && config.headers && !isPublicRoute && !isAffiliatePortalLogin) {
        config.headers["Authorization"] = `Bearer ${access}`;
      }
    }

    if (process.env.NODE_ENV === "development") {
      console.debug("[API Request]", {
        method: config.method,
        baseURL: config.baseURL,
        url: config.url,
        hasAccessToken: Boolean(access),
        hasAuthorizationHeader: Boolean(config.headers?.Authorization),
      });
    }

    if (config.data instanceof FormData) {
      delete config.headers["Content-Type"];
    }

    try {
      const method = (config.method || "").toString().toLowerCase();

      if (["post", "put", "patch"].includes(method) && typeof config.url === "string") {
        const url = config.url;
        const looksLikeFile = /\.[a-zA-Z0-9]+(\?|$)/.test(url);

        if (!url.endsWith("/") && !looksLikeFile) {
          config.url = `${url}/`;
        }
      }
    } catch {
      // ignore
    }

    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let pendingQueue: Array<{
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  pendingQueue.forEach((p) => (error ? p.reject(error) : p.resolve(token!)));
  pendingQueue = [];
};

apiClient.interceptors.response.use(
  (response) => {
    const key = response.config.pwaReadCacheKey;
    if (typeof window !== "undefined" && key && key === pwaReadKey(localStorage, apiClient.getUri(response.config))) {
      storePwaRead(localStorage, key, response.data);
    }
    return response;
  },
  async (error: AxiosError<ApiError>) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
    if (typeof window !== "undefined" && !navigator.onLine && !error.response && !axios.isCancel(error) && originalRequest?.pwaReadCacheKey) {
      const key = originalRequest.pwaReadCacheKey;
      if (key === pwaReadKey(localStorage, apiClient.getUri(originalRequest))) {
        const data = readPwaRead(localStorage, key);
        if (data !== undefined) return { data, status: 200, statusText: "Offline", headers: new AxiosHeaders(), config: originalRequest };
      }
    }

    // Subscription suspended for non-payment: the only reachable screen is the payment page.
    // 402: a blocking stage (suspended, first access pending, free trial over) opens only its page.
    if (error.response?.status === 402 && typeof window !== "undefined" && window.location.pathname.startsWith("/home")) {
      const code = (error.response.data as { error?: { detail?: { code?: string } } } | undefined)?.error?.detail?.code;
      const target = code === "onboarding_required" ? "/home/primeiro-acesso" : code === "trial_expired" ? "/home/assinar" : "/home/pagamento";
      if (window.location.pathname !== target) window.location.replace(target);
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (localStorage.getItem("support_access_token")) {
        localStorage.removeItem("support_access_token");
        localStorage.removeItem("support_context");
        localStorage.removeItem("user");
        window.location.href = "/platform/organizations";
        return Promise.reject(error);
      }
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers!["Authorization"] = `Bearer ${token}`;
          return apiClient(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refresh = localStorage.getItem("refresh_token");
      if (!refresh) {
        localStorage.removeItem("access_token");
        
        // Se for uma rota de auth (login/register) falhando com 401, 
        // não redirecionamos para não entrar em loop ou refresh de página.
        const isAuthRoute = 
          originalRequest.url?.includes("/auth/login") || 
          originalRequest.url?.includes("/auth/google") ||
          originalRequest.url?.includes("/auth/register");

        if (!isAuthRoute && typeof window !== "undefined" && !window.location.pathname.includes("/login")) {
          window.location.href = loginPath();
        }
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post<AuthTokens>(`${BASE_URL}auth/token/refresh/`, {
          refresh,
        });
        localStorage.setItem("access_token", data.access);
        processQueue(null, data.access);
        originalRequest.headers!["Authorization"] = `Bearer ${data.access}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        localStorage.removeItem("access_token");
        localStorage.removeItem("refresh_token");
        window.location.href = loginPath();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export const uploadFile = async (url: string, file: File, fieldName: string = "imagem") => {
  const formData = new FormData();
  formData.append(fieldName, file);
  
  const response = await apiClient.post(url, formData);
  return response;
};

export default apiClient;
