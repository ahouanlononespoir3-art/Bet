import type { Metadata, Viewport } from "next";
import { Shell } from "@/components/shell";
import { RegisterSW } from "@/components/register-sw";
import "./globals.css";
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://money-sportpredict.vercel.app"),
  title: {default:"MONEY — Pronostics et analyses sportives",template:"%s | MONEY"},
  description:"Analyses et pronostics sportifs gratuits, probabilités estimées, résultats et statistiques. Les estimations ne garantissent aucun gain.",
  applicationName:"MONEY",
  alternates:{canonical:"/"},
  openGraph:{
    type:"website",locale:"fr_FR",siteName:"MONEY",
    title:"MONEY — Pronostics et analyses sportives",
    description:"Analyses sportives, probabilités estimées et statistiques transparentes.",
    url:"/",images:[{url:"/money-logo.svg",width:760,height:250,alt:"MONEY — Sport Predict"}]
  },
  twitter:{card:"summary",title:"MONEY — Pronostics et analyses sportives",description:"Analyses sportives, probabilités estimées et statistiques transparentes.",images:["/money-logo.svg"]},
  appleWebApp:{capable:true,title:"MONEY",statusBarStyle:"default"},
  icons:{icon:"/icon.svg",apple:"/icon.svg"}
};
export const viewport:Viewport={themeColor:"#101c35",width:"device-width",initialScale:1};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="fr" suppressHydrationWarning><body><Shell>{children}</Shell><RegisterSW/></body></html>;
}
