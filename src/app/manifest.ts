import type { MetadataRoute } from "next";

/** Lets phones add Stackwell to the home screen with its own icon and colors. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Stackwell",
    short_name: "Stackwell",
    description: "The right card for every purchase, plus your offers, credits and bonuses in one place.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#FDF6F0",
    theme_color: "#E8532F",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
