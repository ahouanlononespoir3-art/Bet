import type { Metadata, Viewport } from "next";
import { Shell } from "@/components/shell";
import { RegisterSW } from "@/components/register-sw";
import "./globals.css";
export const metadata: Metadata = {
  title: {default:"MONEY — Analyse sportive",template:"%s · MONEY"},
  description:"Pronostics sportifs statistiques, transparents et gratuits. Les estimations ne garantissent aucun gain.",
  applicationName:"MONEY", appleWebApp:{capable:true,title:"MONEY",statusBarStyle:"default"},
  icons:{icon:"/icon.svg",apple:"/icon-192.png"}
};
export const viewport:Viewport={themeColor:"#101c35",width:"device-width",initialScale:1};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="fr" suppressHydrationWarning><body><Shell>{children}</Shell><RegisterSW/></body></html>;
}
