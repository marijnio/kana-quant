import { NextResponse } from "next/server";
import pkg from "@/package.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      app: "kana-quant",
      version: pkg.version,
      pid: process.pid,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
