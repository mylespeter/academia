import type { Tone } from "@/components/ui/feedback";

export type ExamRow = {
  id: string;
  title: string;
  status: "draft" | "published" | "closed";
  starts_at: string | null;
  ends_at: string | null;
  duration_minutes: number | null;
  course_id: string;
  course_code: string;
  course_name: string;
  course_color: string;
  questions_count: number;
  total_points: number;
  attempts_count: number;
  live_count: number;
  pending_count: number;
  avg_pct: number | null;
  students_count: number;
  assessment_label: string | null;
  settings?: Record<string, unknown>;
};

export const EXAM_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "gray" },
  published: { label: "Publié", tone: "green" },
  closed: { label: "Fermé", tone: "navy" },
};

