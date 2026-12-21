import type { Instrumentation } from "next";

/**
 * Uncaught server errors (rendering, route handlers, server actions) go to
 * the error log on /admin as well as the platform log (DECISIONS.md D36).
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logServerError } = await import("./lib/ops");
  await logServerError(context.routeType, request.path, err);
};
