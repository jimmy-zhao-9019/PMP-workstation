import type { PlanTask } from "@/lib/store";

export type Material = {
  id: string;
  name: string;
  folder: string;
  module: string;
  moduleName: string;
  type: string;
  ext: string;
  group: string | null;
  size: number;
  relpath: string;
};

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(start: Date, n: number): string {
  const d = new Date(start);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

// Build a compressed 30-day (or N-day) three-round study plan from materials.
export function generatePlan(
  materials: Material[],
  examDate: string,
  startDate: string,
): PlanTask[] {
  const start = new Date(startDate + "T00:00:00");
  const exam = new Date(examDate + "T00:00:00");
  const totalDays = Math.max(
    1,
    Math.round((exam.getTime() - start.getTime()) / 86400000),
  );
  const baseDays = Math.max(1, Math.round(totalDays * 0.45));
  const boostDays = Math.max(1, Math.round(totalDays * 0.3));

  const byGroup = (g: string) =>
    materials.filter((m) => m.module === "video" && m.group === g);
  const byModule = (mod: string) => materials.filter((m) => m.module === mod);

  const baseVideos = byGroup("第六版精讲");
  const boostVideos = byGroup("第七版精讲");
  const sprintVideos = byGroup("冲刺串讲");
  const mockVideos = byGroup("模考讲题·一").concat(byGroup("模考讲题·二"));

  const chapters = byModule("practice").filter(
    (m) => m.folder.includes("A005"),
  );
  const agile = byModule("practice").filter((m) => m.folder.includes("A007"));
  const multi = byModule("practice").filter((m) => m.folder.includes("A010"));
  const mocks = byModule("mock");
  const comprehensive = byModule("practice").filter((m) =>
    m.folder.includes("A012"),
  );

  const tasks: PlanTask[] = [];
  let tid = 0;
  const push = (
    phase: string,
    date: string,
    title: string,
    module: string,
    ids: string[],
  ) => {
    tasks.push({
      id: `t${++tid}`,
      date,
      phase,
      title,
      module,
      resourceIds: ids,
      done: false,
    });
  };

  // 基础阶段：第六版视频 + 章节练习
  let day = 0;
  const baseChunk = Math.ceil(baseVideos.length / baseDays) || 1;
  for (let i = 0; i < baseVideos.length; i += baseChunk) {
    const slice = baseVideos.slice(i, i + baseChunk);
    const ch = chapters[Math.floor(i / baseChunk) % (chapters.length || 1)];
    push(
      "基础",
      addDays(start, day),
      `第六版精讲（第 ${i / baseChunk + 1} 组）+ 章节练习`,
      "video",
      ch ? slice.map((v) => v.id).concat(ch.id) : slice.map((v) => v.id),
    );
    day++;
    if (day >= baseDays) break;
  }
  // 提升阶段：第七版视频 + 敏捷 + 多选
  let d2 = 0;
  const items2: { title: string; module: string; ids: string[] }[] = [];
  const boostChunk = Math.ceil(boostVideos.length / boostDays) || 1;
  for (let i = 0; i < boostVideos.length; i += boostChunk) {
    const slice = boostVideos.slice(i, i + boostChunk);
    items2.push({
      title: `第七版精讲（第 ${i / boostChunk + 1} 组）`,
      module: "video",
      ids: slice.map((v) => v.id),
    });
  }
  agile.forEach((a, idx) =>
    items2.push({ title: `敏捷专项 ${idx + 1}`, module: "practice", ids: [a.id] }),
  );
  multi.forEach((m, idx) =>
    items2.push({ title: `多选题 ${idx + 1}`, module: "practice", ids: [m.id] }),
  );
  for (let i = 0; i < items2.length; i++) {
    push("提升", addDays(start, baseDays + d2), items2[i].title, items2[i].module, items2[i].ids);
    d2++;
    if (d2 >= boostDays) break;
  }
  // 冲刺阶段：冲刺视频 + 模考 + 综合
  let d3 = 0;
  const items3: { title: string; module: string; ids: string[] }[] = [];
  sprintVideos.forEach((v, idx) =>
    items3.push({ title: `冲刺串讲 ${idx + 1}`, module: "video", ids: [v.id] }),
  );
  mocks.forEach((m, idx) =>
    items3.push({ title: `模拟考试 ${idx + 1}`, module: "mock", ids: [m.id] }),
  );
  comprehensive.forEach((c, idx) =>
    items3.push({ title: `考前综合 ${idx + 1}`, module: "practice", ids: [c.id] }),
  );
  mockVideos.forEach((v, idx) =>
    items3.push({ title: `模考讲题 ${idx + 1}`, module: "video", ids: [v.id] }),
  );
  const remain = totalDays - baseDays - boostDays;
  for (let i = 0; i < items3.length; i++) {
    push("冲刺", addDays(start, baseDays + boostDays + (i % Math.max(1, remain))), items3[i].title, items3[i].module, items3[i].ids);
  }
  return tasks;
}
