import type { SVGProps } from "react";
const paths: Record<string,React.ReactNode> = {
  home:<><path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-8h6v8"/></>,
  calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/></>,
  more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  chart:<><path d="M3 3v18h18"/><path d="m6 15 5-5 4 3 6-8"/></>,
  layers:<><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  bar:<><path d="M4 21h17M7 17V9m5 8V4m5 13v-6"/></>,
  star:<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>,
  database:<><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 4 16 4 16 0V5M4 12v6c0 4 16 4 16 0v-6"/></>,
  info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/></>,
  sun:<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/></>,
  moon:<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z"/>,
  arrow:<><path d="M4 12h15m-6-6 6 6-6 6"/></>,
  shield:<><path d="M12 2 4 5v6c0 5 3 8 8 11 5-3 8-6 8-11V5z"/><path d="m9 12 2 2 4-5"/></>,
  search:<><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,
  settings:<><circle cx="12" cy="12" r="4"/><path d="m9 3 1 2h4l1-2 3 2-1 3 2 2 2 1v3l-3 1-1 2 1 3-3 2-2-2h-3l-2 2-3-2 1-3-2-2-2-1v-3l3-1 1-2-1-3z"/></>,
  bell:<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 20h4"/></>
};
export function Icon({name,...props}: SVGProps<SVGSVGElement> & {name:string}) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]??paths.info}</svg>;
}
