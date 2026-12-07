import { z } from "zod";
import type { components } from "@/lib/api-schema";

const statuses = ["queued", "processing", "ready", "failed"] as const;
const qualities = [
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "blunder",
  "forced",
] as const;

export const chessSummarySchema = z.object({
  id: z.uuid(),
  white: z.string().nullable(),
  black: z.string().nullable(),
  result: z.enum(["1-0", "0-1", "1/2-1/2", "*"]),
  playedOn: z.iso.date().nullable(),
  status: z.enum(statuses),
  createdAt: z.iso.datetime({ offset: true }),
  moveCount: z.number().int().positive(),
}) satisfies z.ZodType<components["schemas"]["ChessGameSummaryDto"]>;

export const chessPageSchema = z.object({
  items: z.array(chessSummarySchema),
  hasMore: z.boolean(),
}) satisfies z.ZodType<components["schemas"]["ChessGamePage"]>;

const moveSchema = z.object({
  ply: z.number().int().positive(),
  moveNumber: z.number().int().positive(),
  side: z.enum(["white", "black"]),
  san: z.string(),
  beforeFen: z.string(),
  afterFen: z.string(),
  from: z.string().regex(/^[a-h][1-8]$/),
  to: z.string().regex(/^[a-h][1-8]$/),
});

export const chessGameSchema = z.object({
  game: chessSummarySchema,
  pgn: z.string(),
  site: z.string().nullable(),
  event: z.string().nullable(),
  errorCode: z.string().nullable(),
  version: z.number().int().positive(),
  moves: z.array(moveSchema),
  analysis: z
    .object({
      overview: z.object({
        summary: z.string(),
        turningPoint: z.string(),
        trainingPlan: z.array(z.string()),
      }),
      moves: z.array(
        z.object({
          ply: z.number().int().positive(),
          quality: z.enum(qualities),
          explanation: z.string(),
          bestMove: z.string(),
        }),
      ),
    })
    .nullable(),
}) satisfies z.ZodType<components["schemas"]["ChessGameDto"]>;

export type ChessGame = z.infer<typeof chessGameSchema>;
export type ChessSummary = z.infer<typeof chessSummarySchema>;
