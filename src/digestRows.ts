// Tạo sẵn các dòng giờ từ thống kê hoạt động (digest) để người dùng duyệt, tổng không vượt ngân sách giờ.
export interface DigestProject {
  project: string;
  name: string;
  sources?: string[];
  minutes: number;
  promptCount?: number;
  prompts?: string[];
  actions?: { commands?: number; fileChanges?: number; threads?: string[] };
}

export interface DigestRow {
  workspace: string;
  name: string;
  hours: number;
  evidence: string;
}

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const STEP = 0.5;

/** Phân bổ ngân sách giờ theo tỷ lệ phút làm việc, làm tròn 0.5h, mỗi dòng tối thiểu 0.5h, tổng ≤ budget. */
export function allocateHours(minutes: number[], budget: number): number[] {
  const slots = Math.floor(budget / STEP);
  if (slots <= 0 || minutes.length === 0) return minutes.map(() => 0);
  const total = minutes.reduce((s, m) => s + m, 0) || 1;
  const wantSlots = minutes.map((m) => Math.max(1, Math.round(m / 60 / STEP)));
  let sum = wantSlots.reduce((s, x) => s + x, 0);
  const result = [...wantSlots];
  if (sum > slots) {
    // Co theo tỷ lệ rồi bớt dần ở dòng lớn nhất
    for (let i = 0; i < result.length; i++) result[i] = Math.max(1, Math.floor((minutes[i] / total) * slots));
    sum = result.reduce((s, x) => s + x, 0);
    while (sum > slots) {
      let k = 0;
      for (let i = 1; i < result.length; i++) if (result[i] > result[k]) k = i;
      if (result[k] <= 1) break;
      result[k] -= 1;
      sum -= 1;
    }
    // Quá nhiều dòng (> slots): bỏ các dòng nhỏ nhất
    if (sum > slots) {
      const order = result.map((_, i) => i).sort((a, b) => minutes[a] - minutes[b]);
      for (const i of order) {
        if (sum <= slots) break;
        sum -= result[i];
        result[i] = 0;
      }
    }
  }
  return result.map((x) => x * STEP);
}

export function buildDigestRows(projects: DigestProject[], budgetHours: number): DigestRow[] {
  const usable = projects.filter((p) => p.minutes >= 5).sort((a, b) => b.minutes - a.minutes);
  const hours = allocateHours(usable.map((p) => p.minutes), budgetHours);
  return usable
    .map((p, i) => {
      const thread = p.actions?.threads?.[0];
      const prompt = p.prompts?.[0];
      const name = clip(thread || prompt || `Làm việc trên ${p.name}`, 80);
      const bits = [`${Math.round(p.minutes)}p`];
      if (p.actions?.commands) bits.push(`${p.actions.commands} lệnh`);
      if (p.actions?.fileChanges) bits.push(`${p.actions.fileChanges} file`);
      if (p.sources?.length) bits.push(p.sources.join(", "));
      return { workspace: p.name, name, hours: hours[i], evidence: bits.join(" · ") };
    })
    .filter((r) => r.hours > 0);
}
