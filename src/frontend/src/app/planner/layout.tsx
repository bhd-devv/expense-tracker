import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  manifest: "/planner.webmanifest",
  appleWebApp: { capable: true, title: "Планер", statusBarStyle: "default" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
