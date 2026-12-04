import { z } from "zod";
import type { components } from "@/lib/api-schema";
import { nothing, request } from "@/lib/api";

export const priorities = ["low", "normal", "high"] as const;
export const statuses = [
  "overdue",
  "today",
  "upcoming",
  "unscheduled",
  "done",
] as const;
const priority = z.enum(priorities);
const status = z.enum(statuses);
const fields = {
  title: z.string(),
  notes: z.string(),
  priority,
  dueDate: z.iso.date().nullable(),
  dueTime: z.iso.time().nullable(),
};
export const itemSchema = z.object({
  ...fields,
  id: z.uuid(),
  notify: z.boolean(),
  noticeState: z.enum(["sending", "sent", "failed", "unknown"]).nullable(),
  status,
  version: z.number().int(),
}) satisfies z.ZodType<components["schemas"]["PlannerItemDto"]>;
const boardSchema = z.object({
  today: z.iso.date(),
  items: z.array(itemSchema),
  counts: z.object({
    today: z.number().int(),
    overdue: z.number().int(),
    done: z.number().int(),
  }),
  hasMore: z.boolean(),
}) satisfies z.ZodType<components["schemas"]["PlannerDto"]>;
const draftSchema = z.object({
  ...fields,
  needsClarification: z.boolean(),
  transcript: z.string(),
}) satisfies z.ZodType<components["schemas"]["PlannerDraftDto"]>;

export type PlannerItem = z.infer<typeof itemSchema>;
export type PlannerDraft = z.infer<typeof draftSchema>;
export type PlannerStatus = z.infer<typeof status>;
export type PlannerFields = Pick<
  PlannerItem,
  "title" | "notes" | "priority" | "dueDate" | "dueTime" | "notify"
>;
export type PlannerInput = components["schemas"]["PlannerInput"];
export type Board = z.infer<typeof boardSchema>;

export const plannerApi = {
  list: (query: string) => request(`/planner?${query}`, boardSchema),
  get: (id: string) =>
    request(`/planner/${encodeURIComponent(id)}`, itemSchema),
  save: (id: string, value: PlannerInput) =>
    request(`/planner/${id}`, itemSchema, "PUT", value),
  complete: (item: PlannerItem) =>
    request(`/planner/${item.id}/completion`, itemSchema, "PUT", {
      done: item.status !== "done",
      version: item.version,
    } satisfies components["schemas"]["PlannerCompletion"]),
  remove: (item: PlannerItem) =>
    request(`/planner/${item.id}?version=${item.version}`, nothing, "DELETE"),
  draft: (text: string, signal?: AbortSignal) =>
    request(
      "/planner/draft",
      draftSchema,
      "POST",
      { text } satisfies components["schemas"]["PlannerDraftRequest"],
      signal,
    ),
  voice: (audio: Blob) => {
    const form = new FormData();
    form.set("audio", audio, "recording");
    return request("/planner/draft/audio", draftSchema, "POST", form);
  },
};
