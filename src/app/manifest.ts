import type { MetadataRoute } from "next";

/** يجعل المنصة قابلة للتثبيت كتطبيق على الهاتف والحاسوب (أيقونة على الشاشة الرئيسية، فتح دون شريط المتصفح). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "أستاذي — منصة أستاذ التربية البدنية والرياضية",
    short_name: "أستاذي",
    description: "تسيير التلاميذ والمناداة والتقييم ووثائق أستاذ التربية البدنية.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    dir: "rtl",
    lang: "ar",
    background_color: "#f6f8f7",
    theme_color: "#0f6051",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "المناداة", url: "/attendance", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "الكراس اليومي", url: "/professor-documents/daily-log", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "التلاميذ", url: "/students", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
