import { NextRequest, NextResponse } from "next/server";
import { readStore, writeStore } from "@/lib/store";

export async function GET() {
  return NextResponse.json(readStore());
}

export async function POST(req: NextRequest) {
  const patch = await req.json();
  const store = readStore();
  const merged = { ...store, ...patch };
  writeStore(merged);
  return NextResponse.json(merged);
}
