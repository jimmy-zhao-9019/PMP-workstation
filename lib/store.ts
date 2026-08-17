import fs from "fs";
import path from "path";

const STORE_DIR = path.join(process.cwd(), "data", "store");
const STORE_FILE = path.join(STORE_DIR, "store.json");

export type PlanTask = {
  id: string;
  date: string; // YYYY-MM-DD
  phase: string; // 基础/提升/冲刺
  title: string;
  module: string; // video/practice/mock/...
  resourceIds: string[];
  done: boolean;
};

export type Store = {
  examDate?: string; // YYYY-MM-DD
  startDate?: string;
  videoProgress?: Record<string, { position: number; done: boolean }>;
  materials?: Record<string, { opened: number; done: boolean }>;
  quiz?: Record<
    string,
    {
      correct: number;
      wrong: number;
      lastChoice?: string;
      reviewed?: boolean;
    }
  >;
  checkins?: Record<string, boolean>;
  plan?: PlanTask[];
};

export function readStore(): Store {
  try {
    return JSON.parse(fs.readFileSync(STORE_FILE, "utf-8"));
  } catch {
    return {};
  }
}

export function writeStore(s: Store): void {
  fs.mkdirSync(STORE_DIR, { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(s, null, 2), "utf-8");
}
