import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ProSalud Servicios Integrales",
    short_name: "ProSalud",
    description:
      "Sistema administrativo, cotizaciones y notas de entrega de ProSalud.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#eef3f5",
    theme_color: "#4a7312",
    lang: "es-VE",
    icons: [
      {
        src: "/Logoredondo.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/Logoredondo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
