import { COMMON_TLDS, isValidDomain } from "@/types/domains";

export function parseSearch(input: unknown, extensions?: unknown) {
  if (typeof input !== "string") return null;
  const raw = input.trim().toLowerCase();
  const [name, ...rest] = raw.split(".");
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name) || name === "www") return null;
  const suffix = rest.length ? "." + rest.join(".") : "";
  const valid = (value: unknown): value is string => typeof value === "string" && value.startsWith(".") && isValidDomain(name + value);
  if (rest.length && !valid(suffix)) return null;
  const list = extensions ?? (suffix ? [suffix] : COMMON_TLDS.slice(0, 9));
  if (!Array.isArray(list) || !list.length || list.length > 12 || !list.every(valid)) return null;
  return { name, requested: Array.from(new Set<string>(list)) };
}
