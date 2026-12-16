import { cookies } from "next/headers";
import { AGENT_KEY_COOKIE } from "../../../../../features/agent/proxy";

export const POST = async (request: Request) => {
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return new Response(null, { status: 403 });
  }

  const key = (await cookies()).get(AGENT_KEY_COOKIE)?.value;
  if (!key) {
    return Response.json(
      {
        error: {
          message:
            "No OpenRouter API key is stored. Connect in the agent panel.",
        },
      },
      { status: 401 },
    );
  }

  const headers = new Headers(request.headers);
  for (const name of [
    "host",
    "cookie",
    "origin",
    "connection",
    "content-length",
    "accept-encoding",
  ]) {
    headers.delete(name);
  }

  headers.set("authorization", `Bearer ${key}`);
  const upstream = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers,
      body: await request.arrayBuffer(),
      signal: request.signal,
    },
  );
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "content-type":
        upstream.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    },
  });
};
