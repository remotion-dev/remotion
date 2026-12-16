// Next.js prefixes its own routes and assets, but public files and the API
// must be addressed with the base path explicitly.
export const BASE_PATH =
  typeof process === "undefined"
    ? ""
    : (process.env.NEXT_PUBLIC_BASE_PATH ?? "");
