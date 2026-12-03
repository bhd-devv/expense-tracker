import type { Metadata } from "next";
import Planner from "@/features/planner/planner";
import "./planner.css";

export const metadata: Metadata = {
  title: "Lime · Планер / Planner",
  description: "Разові справи та нагадування. Tasks and reminders.",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ task?: string | string[] }>;
}) {
  const { task } = await searchParams;
  return <Planner initialTask={typeof task === "string" ? task : undefined} />;
}
