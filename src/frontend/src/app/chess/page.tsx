import type { Metadata } from "next";
import ChessApp from "@/features/chess/chess-app";
import "./chess.css";

export const metadata: Metadata = {
  title: "Lime Chess · Шахи",
  description:
    "Імпорт PGN, перегляд партій та аналіз ходів. PGN import and move analysis.",
  manifest: "/chess.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Lime Chess",
    statusBarStyle: "default",
  },
  icons: { icon: "/lime-chess-192.png" },
};

export default function Page() {
  return <ChessApp />;
}
