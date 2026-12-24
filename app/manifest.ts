import type { MetadataRoute } from "next";
import { siteDescription, siteName } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  const icon = (name: string, purpose: "any" | "maskable") =>
    [192, 512].map((size) => ({ src: `/icons/${name}-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose }));
  return {
    id: "/",
    name: siteName,
    short_name: siteName,
    description: siteDescription,
    lang: "th",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#d5d0e8",
    background_color: "#d5d0e8",
    categories: ["lifestyle", "health"],
    icons: [...icon("icon", "any"), ...icon("maskable", "maskable")]
  };
}
