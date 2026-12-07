import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kana — Local AI Trading Execution Coach & Chart Journal",
    short_name: "Kana",
    description:
      "Screenshot-driven local trading journal and student-coached execution desk powered by Gemini and your local trading book library.",
    start_url: "/",
    display: "standalone",
    background_color: "#F4F8FC",
    theme_color: "#DC3B3B",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
