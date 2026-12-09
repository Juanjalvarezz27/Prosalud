import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { getCompanySettings } from "@/src/lib/company/service";

// Sirve el logotipo de la empresa como recurso binario cacheable evitando inyectar Base64 en HTML SSR
export async function GET(request: NextRequest) {
  return withApiErrorHandling("company/logo GET", async () => {
    const company = await getCompanySettings();
    const dataUrl = company.logoDataUrl?.trim() ?? "";
    const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i.exec(
      dataUrl
    );

    if (!match) {
      return NextResponse.redirect(new URL("/logo.png", request.url), {
        status: 307,
      });
    }

    const mimeSub = match[1].toLowerCase();
    const contentType = mimeSub === "png" ? "image/png" : "image/jpeg";
    const buffer = Buffer.from(match[2], "base64");
    const etag = `"${createHash("sha256").update(buffer).digest("hex").slice(0, 16)}"`;

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        },
      });
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        ETag: etag,
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  });
}
