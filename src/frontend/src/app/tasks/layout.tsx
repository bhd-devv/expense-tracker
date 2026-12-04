import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  manifest: "/tasks.webmanifest",
  appleWebApp: { capable: true, title: "Завдання", statusBarStyle: "default" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
