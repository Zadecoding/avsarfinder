import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AvsarFinder — Find the best avsar for you",
    short_name: "AvsarFinder",
    description:
      "Find the best avsar for you. Discover verified Central, State & UT government jobs, welfare schemes, scholarships, fellowships, and apprenticeships across India.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0b192c",
    icons: [
      {
        src: "/icon.png",
        sizes: "64x64",
        type: "image/png",
      },
      {
        src: "/apple-icon.png",
        sizes: "256x256",
        type: "image/png",
      },
    ],
  };
}
