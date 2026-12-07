import { NextResponse } from "next/server";
import { getBookLibraryInfo } from "@/lib/books";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const library = getBookLibraryInfo();
    return NextResponse.json(library);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load book library.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
