// Mặc định khi tạo task con / log giờ trên Redmine (tracker cho task con, activity mặc định).
export interface RedmineDefaults {
  tracker?: string;
  activity?: string;
}

const KEY = "logtime_redmine_defaults";
export const FALLBACK_ACTIVITY = "Development";

export function loadRedmineDefaults(): RedmineDefaults {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function saveRedmineDefaults(d: RedmineDefaults) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* ignore */
  }
}
