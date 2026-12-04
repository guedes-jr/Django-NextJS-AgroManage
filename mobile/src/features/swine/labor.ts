import { z } from 'zod';
import type { User } from '../auth/contracts';
import { canWriteSwine } from './contracts';
import { canReadSwineSales } from './sales';

/** Swine labor (S03): paid expense `LABOR-SWINE-<key>`, same rules as the web form and finance/swine_labor.py. */
export const laborSectors = z.enum(['Geral', 'Maternidade', 'Creche', 'Crescimento', 'Engorda', 'Fábrica de ração', 'Limpeza / Manutenção', 'Reprodução']);
export const laborTypes = z.enum(['daily', 'monthly', 'hourly']);
export type LaborSector = z.infer<typeof laborSectors>;
export type LaborType = z.infer<typeof laborTypes>;

export function canReadSwineLabor(user: User) {
  return canReadSwineSales(user);
}
export function canWriteSwineLabor(user: User) {
  return canReadSwineLabor(user) && canWriteSwine(user);
}

const positive = (digits: number, places: number) => z.string().trim()
  .regex(new RegExp(`^\\d{1,${digits}}(?:[.,]\\d{1,${places}})?$`))
  .transform(value => value.replace(',', '.'))
  .refine(value => Number(value) > 0);

export const laborCommandSchema = z.object({
  request_key: z.uuid(),
  date: z.iso.date(),
  sector: laborSectors,
  worker: z.string().trim().min(1).max(150),
  activity: z.string().trim().min(1).max(150),
  type: laborTypes,
  people: z.number().int().min(1).max(999999),
  quantity: positive(8, 2),
  rate: positive(10, 2),
  observations: z.string().trim().max(2000),
}).strict();
export type LaborCommand = z.infer<typeof laborCommandSchema>;

/** Total in cents-exact decimal text, rounding half up like the server (monthly ignores the quantity). */
export function laborTotal(type: LaborType, people: number, quantity: string, rate: string): string | null {
  const scaled = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(2, '0'));
  };
  if (!Number.isInteger(people) || people < 1 || !/^\d+(?:\.\d{1,2})?$/.test(quantity) || !/^\d+(?:\.\d{1,2})?$/.test(rate)) return null;
  const units = type === 'monthly' ? 100n : scaled(quantity);
  const product = BigInt(people) * units * scaled(rate);
  let cents = product / 100n;
  if (product % 100n >= 50n) cents++;
  if (cents < 1n) return null;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

const laborDetails = z.object({
  sector: z.string(), worker: z.string(), activity: z.string(), type: laborTypes,
  people: z.number(), quantity: z.number(), rate: z.number(), observations: z.string().default(''),
});
export type LaborDetails = z.infer<typeof laborDetails>;

/** Details saved by the web or the app in `notes`; older entries keep plain text and return null. */
export function readLaborDetails(notes: string): LaborDetails | null {
  try {
    const value = z.object({ version: z.literal(1), labor: laborDetails }).safeParse(JSON.parse(notes));
    return value.success ? value.data.labor : null;
  } catch {
    return null;
  }
}

export const laborRowSchema = z.object({
  id: z.uuid(),
  description: z.string(),
  amount: z.string().regex(/^\d+\.\d{2}$/),
  due_date: z.iso.date(),
  notes: z.string().default(''),
  reference: z.string().startsWith('LABOR-SWINE-'),
  status: z.string(),
}).passthrough();
export type LaborRow = z.infer<typeof laborRowSchema>;

export const laborPageSchema = z.object({
  count: z.number().int().nonnegative(),
  next: z.string().nullable(),
  results: z.array(laborRowSchema),
});
export type LaborPage = z.infer<typeof laborPageSchema>;

export const laborQuerySchema = z.object({
  start: z.iso.date().optional(),
  end: z.iso.date().optional(),
  page: z.number().int().min(1),
});
export type LaborQuery = z.infer<typeof laborQuerySchema>;
