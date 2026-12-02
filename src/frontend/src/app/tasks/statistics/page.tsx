import type { Metadata } from "next";
import Tasks from "@/features/tasks/tasks";
import "../tasks.css";
import "./statistics.css";

export const metadata: Metadata = {
  title: "Lime · Статистика завдань / Task statistics",
};

export default function Page() {
  return <Tasks statistics />;
}
