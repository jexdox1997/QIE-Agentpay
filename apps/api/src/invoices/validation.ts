import { getAddress, isAddress, parseEther } from 'ethers';
import { z } from 'zod';
import { ApiError } from '../errors.js';

export const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/).refine(isAddress)
  .refine(v => !/^0x0{40}$/i.test(v)).transform(getAddress);
export const invoiceId = z.string().regex(/^0x[0-9a-fA-F]{64}$/).refine(v => !/^0x0{64}$/i.test(v)).transform(v => v.toLowerCase());
export const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/).transform(v => v.toLowerCase());
export const preparation = z.object({
  merchant: address,
  amount: z.string().max(80).regex(/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/).refine(v => {
    try { const wei = parseEther(v); return wei > 0n && wei < 2n ** 256n; } catch { return false; }
  }),
  description: z.string().trim().min(1).max(240).refine(v => !/[\x00-\x1f\x7f]/.test(v)),
  expiresAt: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  notificationChatId: z.string().regex(/^[1-9][0-9]{0,19}$/).optional(),
}).strict();
export function valid<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new ApiError(400, 'INVALID_INVOICE_INPUT', 'Invalid invoice input. Use a public merchant address, positive decimal QIE amount (up to 18 decimals), description and future expiry in Unix seconds.');
  return result.data;
}
