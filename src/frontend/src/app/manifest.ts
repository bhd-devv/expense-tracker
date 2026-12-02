import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Lime",
    short_name: "Lime",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3f5f0",
    theme_color: "#f3f5f0",
    icons: [
      { src: "/lime-192.png", sizes: "192x192", type: "image/png" },
      { src: "/lime-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
