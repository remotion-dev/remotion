import { cookies } from "next/headers";
import {
  AGENT_KEY_COOKIE,
  AGENT_PROXY_PATH,
} from "../../../../features/agent/proxy";

export const GET = async () =>
  Response.json({ stored: (await cookies()).has(AGENT_KEY_COOKIE) });

export const PUT = async (request: Request) => {
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return new Response(null, { status: 403 });
  }

  const { key } = (await request.json()) as { key: unknown };
  if (typeof key !== "string" || key.trim() === "") {
    return new Response(null, { status: 400 });
  }

  (await cookies()).set(AGENT_KEY_COOKIE, key.trim(), {
    httpOnly: true,
    sameSite: "strict",
    secure:
      new URL(request.headers.get("origin") ?? request.url).protocol ===
      "https:",
    path: AGENT_PROXY_PATH,
    maxAge: 60 * 60 * 24 * 365,
  });
  return new Response(null, { status: 204 });
};

export const DELETE = async (request: Request) => {
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return new Response(null, { status: 403 });
  }

  (await cookies()).delete({ name: AGENT_KEY_COOKIE, path: AGENT_PROXY_PATH });
  return new Response(null, { status: 204 });
};
