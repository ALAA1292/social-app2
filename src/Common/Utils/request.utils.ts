import { BadRequestException } from "./Errors/exceptions.error.js";

// form-data sends one value as a string and many values as an array
export const toStringList = (value: unknown): string[] => {
  const list = Array.isArray(value) ? value : value === undefined || value === "" ? [] : [value];
  return [...new Set(list.map(String))];
};

// form-data sends booleans as "true" / "false"
export const toBoolean = (value: unknown, fallback: boolean): boolean => {
  if (value === undefined || value === "") return fallback;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new BadRequestException("expected true or false", null, "INVALID_BOOLEAN");
};

export const toEnum = <T extends string>(
  enumObj: Record<string, T>,
  value: unknown,
  fallback: T,
  field: string
): T => {
  if (value === undefined || value === "") return fallback;
  const allowed = Object.values(enumObj);
  if (allowed.includes(value as T)) return value as T;
  throw new BadRequestException(`invalid ${field}`, { allowed }, "INVALID_ENUM");
};

export const assertId = (id: string, field = "id") => {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new BadRequestException(`invalid ${field}`, null, "INVALID_ID");
  return id;
};

export const getPagination = (page: number, limit: number) => ({
  page: Math.max(1, page),
  limit: Math.min(Math.max(1, limit), 50),
});

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
