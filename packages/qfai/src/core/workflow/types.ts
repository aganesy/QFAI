// The work types, one built-in plan each.
export const WORK_TYPES = ["fix", "change", "upkeep", "decide", "release"] as const;

export type WorkType = (typeof WORK_TYPES)[number];

export function isWorkType(value: unknown): value is WorkType {
  return WORK_TYPES.some((type) => type === value);
}
