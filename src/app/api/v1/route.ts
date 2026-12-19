import { NextResponse } from "next/server";
import { data, upcoming, history } from "@/lib/money/data";
export const dynamic="force-dynamic";
export async function GET(request:Request) {
  const resource=new URL(request.url).searchParams.get("resource")??"upcoming";
  if(resource==="sources") return NextResponse.json({updatedAt:data.updatedAt,providers:data.providers});
  if(resource==="history") return NextResponse.json({updatedAt:data.updatedAt,rows:history().slice(0,500)});
  if(resource==="upcoming") return NextResponse.json({updatedAt:data.updatedAt,rows:upcoming()});
  return NextResponse.json({error:"Ressource inconnue."},{status:400});
}
