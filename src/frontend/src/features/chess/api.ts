import { z } from "zod";
import type { components } from "@/lib/api-schema";

const statuses = ["queued", "processing", "ready", "failed"] as const;
const qualities = ["best", "good", "inaccuracy", "mistake", "blunder"] as const;
const side = z.enum(["white", "black"]);
const square = z.string().regex(/^[a-h][1-8]$/);

export const chessSummarySchema = z.object({
  id: z.uuid(),
  white: z.string().nullable(),
  black: z.string().nullable(),
  result: z.enum(["1-0", "0-1", "1/2-1/2", "*"]),
  playedOn: z.iso.date().nullable(),
  status: z.enum(statuses),
  createdAt: z.iso.datetime({ offset: true }),
  moveCount: z.number().int().positive(),
  title: z.string().nullable(),
}) satisfies z.ZodType<components["schemas"]["ChessGameSummaryDto"]>;

export const chessPageSchema = z.object({
  items: z.array(chessSummarySchema),
  hasMore: z.boolean(),
}) satisfies z.ZodType<components["schemas"]["ChessGamePage"]>;

const moveSchema = z.object({
  ply: z.number().int().positive(),
  moveNumber: z.number().int().positive(),
  side,
  san: z.string(),
  beforeFen: z.string(),
  afterFen: z.string(),
  from: square,
  to: square,
});

const evaluation = z.object({
  centipawns: z.number().int().nullable(),
  mateIn: z.number().int().nonnegative().nullable(),
  matingSide: side.nullable(),
  whiteChances: z.number().min(0).max(100),
});

const sideReview = z.object({
  accuracy: z.number().min(0).max(100).nullable(),
  inaccuracies: z.number().int().nonnegative(),
  mistakes: z.number().int().nonnegative(),
  blunders: z.number().int().nonnegative(),
});

const engineAnalysis = z.object({
  engine: z.string(),
  nodes: z.number().int().positive(),
  moves: z
    .array(
      z.object({
        ply: z.number().int().positive(),
        before: evaluation,
        after: evaluation,
        loss: z.number().min(0).max(100),
        accuracy: z.number().min(0).max(100),
        quality: z.enum(qualities),
        recommendation: z.object({
          moves: z.array(z.string()).min(1),
          from: square,
          to: square,
          afterFen: z.string(),
          steps: z
            .array(
              z.object({
                san: z.string(),
                from: square,
                to: square,
                fen: z.string(),
              }),
            )
            .min(1)
            .nullish(),
          legalMoves: z
            .array(z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/))
            .nullish(),
        }),
      }),
    )
    .min(1),
  white: sideReview,
  black: sideReview,
  keyPlies: z.array(z.number().int().positive()),
}) satisfies z.ZodType<components["schemas"]["ChessEngineAnalysis"]>;

export const chessExplanationSchema = z.object({
  ply: z.number().int().positive(),
  text: z.string().min(1),
}) satisfies z.ZodType<components["schemas"]["ChessExplanationDto"]>;

export const chessGameSchema = z.object({
  game: chessSummarySchema,
  pgn: z.string(),
  site: z.string().nullable(),
  event: z.string().nullable(),
  errorCode: z.string().nullable(),
  version: z.number().int().positive(),
  moves: z.array(moveSchema),
  analysis: engineAnalysis.nullable(),
  explanations: z.array(chessExplanationSchema),
  summary: z.string().nullable(),
}) satisfies z.ZodType<components["schemas"]["ChessGameDto"]>;

export type ChessGame = z.infer<typeof chessGameSchema>;
export type ChessSummary = z.infer<typeof chessSummarySchema>;
export type ChessExplanation = z.infer<typeof chessExplanationSchema>;
