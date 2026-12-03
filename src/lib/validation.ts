import { z } from "zod";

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

export const roomSchema = z.object({
  name: z.string().trim().min(2, "Room name must be at least 2 characters").max(50),
  password: z
    .string()
    .max(64, "Password must be 64 characters or fewer")
    .optional()
    .transform((value) => value?.trim() || undefined),
  currencySymbol: z.string().trim().min(1, "Choose a currency symbol").max(3),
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

export const roomSettingsSchema = roomSchema.extend({
  removePassword: z.string().optional(),
});
