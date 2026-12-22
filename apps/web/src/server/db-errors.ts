/** Postgres unique-violation constraint name, if `error` (or a wrapped cause) is one. */
export function uniqueViolation(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if (typeof current === "object" && "code" in current && current.code === "23505") {
      return "constraint" in current ? String(current.constraint) : "";
    }
    current = typeof current === "object" && "cause" in current ? current.cause : null;
  }
  return null;
}
