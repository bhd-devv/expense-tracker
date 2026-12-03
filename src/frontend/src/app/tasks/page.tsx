import type { Metadata } from "next";
import Tasks from "@/features/tasks/tasks";
import "./tasks.css";
import "./statistics/statistics.css";

export const metadata: Metadata = {
  title: "Lime · Завдання / Tasks",
  other: { "page-type": "software", "site-kind": "software" },
  description: "Щоденні та регулярні завдання. Daily and recurring tasks.",
};

export default function Page() {
  return <Tasks />;
}
