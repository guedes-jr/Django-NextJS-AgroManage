// Remembers the last milk entry per farm on this device to speed up the next one.
// Convenience only: nothing here is sent to the API until the user reviews and saves.

export type LastCowMilk = {
  morning: string;
  afternoon: string;
  evening: string;
  oxytocin_ml: string;
  discarded_liters: string;
  discard_reason: string;
  tank: string;
};

export type LastTotalMilk = { tank: string };

const key = (kind: "cow" | "total", farm: string) => `fazenda.dairy-milk-last.${kind}.${farm}`;

function read<T>(kind: "cow" | "total", farm: string): T | null {
  if (!farm) return null;
  try {
    const raw = window.localStorage.getItem(key(kind, farm));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(kind: "cow" | "total", farm: string, value: object) {
  if (!farm) return;
  try {
    window.localStorage.setItem(key(kind, farm), JSON.stringify(value));
  } catch {
    // Private mode or blocked storage: the form simply starts empty next time.
  }
}

export const lastMilkEntry = {
  cow: (farm: string) => read<LastCowMilk>("cow", farm),
  saveCow: (farm: string, value: LastCowMilk) => write("cow", farm, value),
  total: (farm: string) => read<LastTotalMilk>("total", farm),
  saveTotal: (farm: string, value: LastTotalMilk) => write("total", farm, value),
};
