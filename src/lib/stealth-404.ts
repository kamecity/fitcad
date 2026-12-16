import { NextResponse } from "next/server";

export function createStealth404Response(): NextResponse {
  return new NextResponse(null, {
    status: 404,
    headers: {
      "x-robots-tag": "noindex, nofollow, noarchive",
      "cache-control": "no-store",
    },
  });
}
