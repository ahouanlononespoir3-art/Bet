import type { MetadataRoute } from "next";
export default function manifest():MetadataRoute.Manifest {
  return {name:"MONEY — Analyse sportive",short_name:"MONEY",description:"Analyses sportives et suivi des estimations",lang:"fr",start_url:"/",scope:"/",display:"standalone",background_color:"#f3f5f9",theme_color:"#101c35",
    icons:[{src:"/icon-192.png",sizes:"192x192",type:"image/png"},{src:"/icon-512.png",sizes:"512x512",type:"image/png",purpose:"any"}]};
}
