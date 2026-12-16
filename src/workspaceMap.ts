// Ghi nhớ ánh xạ thư mục dự án (workspace) trên máy → project / issue Redmine để lần sau tự gợi ý.
export interface WorkspaceMapping {
  redmineProject?: string;
  redmineIssue?: number;
}

const KEY = "logtime_workspace_map";
const PARENT_KEY = "logtime_project_parent_issue";

const read = <T,>(key: string): Record<string, T> => {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") || {};
  } catch {
    return {};
  }
};
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* ignore */
  }
};
const norm = (s: string) => s.trim().toLowerCase();

export function lookupWorkspace(workspace: string): WorkspaceMapping | undefined {
  return read<WorkspaceMapping>(KEY)[norm(workspace)];
}

export function rememberWorkspace(workspace: string, patch: Partial<WorkspaceMapping>) {
  if (!workspace.trim()) return;
  const map = read<WorkspaceMapping>(KEY);
  const prev = map[norm(workspace)] || {};
  const next = { ...prev, ...patch };
  // Đổi project thì issue cũ không còn hợp lệ
  if (patch.redmineProject && patch.redmineProject !== prev.redmineProject && !("redmineIssue" in patch)) delete next.redmineIssue;
  map[norm(workspace)] = next;
  write(KEY, map);
}

/** Task cha (epic/user story) đã chọn lần trước cho một project Redmine — dùng để tạo task con nhanh. */
export function lookupParentIssue(redmineProject: string): number | undefined {
  return read<number>(PARENT_KEY)[norm(redmineProject)];
}

export function rememberParentIssue(redmineProject: string, parentIssueId: number) {
  const map = read<number>(PARENT_KEY);
  map[norm(redmineProject)] = parentIssueId;
  write(PARENT_KEY, map);
}

export function clearWorkspaceMemory() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(PARENT_KEY);
    localStorage.removeItem("logtime_project_usage");
  } catch {
    /* ignore */
  }
}

const USAGE_KEY = "logtime_project_usage";

export function bumpProjectUsage(redmineProject: string) {
  const map = read<number>(USAGE_KEY);
  map[redmineProject] = (map[redmineProject] || 0) + 1;
  write(USAGE_KEY, map);
}

/** Project Redmine dùng nhiều nhất (giảm dần), để đưa lên đầu danh sách chọn. */
export function frequentProjects(limit = 5): string[] {
  return Object.entries(read<number>(USAGE_KEY))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name]) => name);
}
