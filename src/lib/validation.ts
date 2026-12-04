import { z } from "zod";

import { CURRENCY_CODES } from "@/lib/finance/currency";

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters")
  .max(24, "Display name must be 24 characters or fewer")
  .regex(
    /^[\p{L}\p{N}][\p{L}\p{N} _.'&@-]*$/u,
    "Use letters, numbers, spaces, and simple punctuation",
  );

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address");
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be 72 characters or fewer");

export const signUpSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
});

export const profileSchema = z.object({
  displayName: displayNameSchema,
  bio: z.string().trim().max(160, "Bio must be 160 characters or fewer").optional(),
});

export const gameTypeSchema = z.enum(["blackjack", "in_between"]);

export const roomSchema = z.object({
  name: z.string().trim().min(2, "Room name must be at least 2 characters").max(50),
  password: z
    .string()
    .max(64, "Password must be 64 characters or fewer")
    .optional()
    .transform((value) => value?.trim() || undefined),
  currencySymbol: z.enum(CURRENCY_CODES, { message: "Choose a currency" }),
  gameType: gameTypeSchema.default("blackjack"),
  potRefill: z.string().trim().optional().default(""),
  startingBalance: z.string().trim().default("0"),
  maxPlayers: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? Number(value) : null)),
  visibility: z.enum(["private", "public"]).default("private"),
});

export const joinRoomSchema = z.object({
  password: z.string().max(64).optional(),
});

export const transactionSchema = z.object({
  sessionId: z.string().uuid(),
  fromParticipantId: z.string().uuid(),
  toParticipantId: z.string().uuid(),
  amount: z.string().trim().min(1, "Enter an amount"),
  note: z.string().trim().max(200, "Note must be 200 characters or fewer").optional(),
  idempotencyKey: z.string().uuid(),
});

export const reverseTransactionSchema = z.object({
  transactionId: z.string().uuid(),
  reason: z.string().trim().max(200).optional(),
  idempotencyKey: z.string().uuid(),
});

export const resolveTransactionSchema = z.object({
  sessionId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
});

export const roundBetLimitsSchema = z.object({
  roundId: z.string().uuid(),
  minAmount: z.string().trim().min(1, "Enter a minimum bet"),
  maxAmount: z.string().trim().min(1, "Enter a maximum bet"),
});

export const submitRoundBetSchema = z.object({
  entryId: z.string().uuid(),
  amount: z.string().trim().min(1, "Enter your bet"),
  expectedRevision: z.number().int().nonnegative(),
});

export const roundResultTypeSchema = z.enum(["win", "lose", "draw", "blackjack", "manual"]);

export const submitRoundResultSchema = z.object({
  entryId: z.string().uuid(),
  resultType: roundResultTypeSchema,
  manualAmount: z.string().trim().optional(),
  expectedRevision: z.number().int().nonnegative(),
});

export const verifyRoundEntrySchema = z.object({
  entryId: z.string().uuid(),
  expectedRevision: z.number().int().nonnegative().optional(),
});

export const correctRoundEntrySchema = z.object({
  entryId: z.string().uuid(),
  resultType: roundResultTypeSchema,
  manualAmount: z.string().trim().optional(),
  reason: z.string().trim().max(200, "Reason must be 200 characters or fewer").optional(),
  expectedRevision: z.number().int().nonnegative(),
});

export const finalizeRoundSchema = z.object({
  roundId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  allowIncomplete: z.boolean().default(false),
});

export const roomSettingsSchema = roomSchema.extend({
  removePassword: z.string().optional(),
});

export const inBetweenBetSchema = z.object({
  sessionId: z.string().uuid(),
  participantId: z.string().uuid(),
  amount: z.string().trim().min(1, "Enter a bet"),
  outcome: z.enum(["win", "lose"]),
  idempotencyKey: z.string().uuid(),
});

export const inBetweenSkipSchema = z.object({
  sessionId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
});

export const inBetweenParticipationSchema = z.object({
  sessionId: z.string().uuid(),
  participantId: z.string().uuid(),
  sitOut: z.boolean(),
});

export const inBetweenReorderSchema = z.object({
  sessionId: z.string().uuid(),
  participantIds: z.array(z.string().uuid()).min(1),
});

export const inBetweenSetTurnSchema = z.object({
  sessionId: z.string().uuid(),
  participantId: z.string().uuid(),
});

export const inBetweenAdjustSchema = z.object({
  sessionId: z.string().uuid(),
  participantId: z.string().uuid(),
  amount: z.string().trim().min(1, "Enter an amount"),
  direction: z.enum(["in", "out"]),
  note: z.string().trim().max(200).optional(),
  idempotencyKey: z.string().uuid(),
});

export const inBetweenIdempotencySchema = z.object({
  sessionId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
});

export const inBetweenEndSchema = z.object({
  sessionId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
});
