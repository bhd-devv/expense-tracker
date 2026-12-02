import { z } from "zod";
import { catalogSchema, pageSchema, reportSchema } from "@/lib/api";
import type { components } from "@/lib/api-schema";

const id = z.string().uuid();

export const expenseViewSchema: z.ZodType<
  components["schemas"]["ExpenseView"]
> = z.object({
  connectionId: id.nullable(),
  catalog: catalogSchema,
  page: pageSchema,
  report: reportSchema,
  needsCategorySync: z.boolean().default(false),
});

export const sharingStatusSchema: z.ZodType<
  components["schemas"]["SharingStatus"]
> = z.object({
  connectionId: id.nullable(),
  inviteId: id.nullable(),
  expiresAt: z.string().nullable(),
});

export const invitationSchema: z.ZodType<
  components["schemas"]["SharingInvitation"]
> = z.object({
  id,
  code: z.string(),
  expiresAt: z.string(),
});
