import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { maskPii } from "./lib/log-mask";

// [R7-sec] mask SĐT/PII khỏi error log (defence-in-depth — áp dụng mọi error sink).
function maskedError(e: unknown): string {
  if (e instanceof Error) return maskPii(`${e.name}: ${e.message}\n${e.stack ?? ""}`);
  return maskPii(String(e));
}

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error("[server-error]", maskedError(error));
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware],
}));
