import type { MetadataRoute } from "next";
import { sports } from "@/lib/money/types";

export default function sitemap(): MetadataRoute.Sitemap {
  const base=process.env.NEXT_PUBLIC_SITE_URL ?? "https://money-sportpredict.vercel.app";
  const routes=["/","/calendrier","/analyses","/combines","/historique","/statistiques","/sources","/a-propos",...Object.keys(sports).map(s=>"/sports/"+s)];
  return routes.map(route=>({
    url:new URL(route,base).toString(),
    changeFrequency:route==="/statistiques"?"weekly" as const:"daily" as const,
    priority:route==="/" ? 1 : (route==="/calendrier" || route==="/analyses" ? 0.9 : 0.7)
  }));
}
