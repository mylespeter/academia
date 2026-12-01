import { z } from "zod";

const nullableStr = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.trim() ? v.trim() : null));
const date = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v ? new Date(v) : null))
  .refine((v) => v === undefined || v === null || !isNaN(+v), "date invalide");

export const courseSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(2).max(160),
  description: nullableStr(5000),
  credits: z.number().min(0).max(100).nullable().optional(),
  hours: z.number().int().min(0).max(2000).nullable().optional(),
  academic_year: nullableStr(20),
  semester: nullableStr(30),
  promotion: nullableStr(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  is_active: z.boolean().optional(),
});

export const assessmentSchema = z.object({
  category_id: z.string().uuid(),
  number: z.number().int().min(1).max(999).optional(),
  title: nullableStr(160),
  max_score: z.number().positive().max(10000),
  weight: z.number().min(0).max(100).optional(),
  held_on: nullableStr(20),
  description: nullableStr(2000),
  is_published: z.boolean().optional(),
  /** Évaluation de groupe : le groupement auquel elle appartient. */
  grouping_id: z.string().uuid().nullable().optional(),
  /** Plusieurs cotations (2 ou plus) ; vide = une seule cote. */
  criteria: z
    .array(z.object({ id: z.string().uuid().nullable().optional(), label: z.string().trim().min(1).max(80), max_score: z.number().positive().max(10000) }))
    .max(30)
    .optional(),
});

export const antiCheatSchema = z
  .object({
    block_copy: z.boolean().default(false),
    block_paste: z.boolean().default(false),
    block_context_menu: z.boolean().default(false),
    block_shortcuts: z.boolean().default(false),
    detect_tab_switch: z.boolean().default(false),
    detect_resize: z.boolean().default(false),
    require_fullscreen: z.boolean().default(false),
    camera: z.boolean().default(false),
    camera_interval_sec: z.number().int().min(10).max(600).default(60),
    max_violations: z.number().int().min(0).max(100).default(0),
    one_question_per_page: z.boolean().default(false),
    lock_navigation: z.boolean().default(false),
  })
  .partial();

export type AntiCheat = z.infer<typeof antiCheatSchema>;

export const examSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  description: nullableStr(5000),
  instructions: nullableStr(10000),
  status: z.enum(["draft", "published", "closed"]).optional(),
  starts_at: date,
  ends_at: date,
  duration_minutes: z.number().int().min(1).max(1440).nullable().optional(),
  max_attempts: z.number().int().min(1).max(50).optional(),
  shuffle_questions: z.boolean().optional(),
  shuffle_options: z.boolean().optional(),
  partial_credit: z.boolean().optional(),
  show_results: z.enum(["immediate", "after_close", "never"]).optional(),
  show_correct_answers: z.boolean().optional(),
  settings: antiCheatSchema.optional(),
  assessment_id: z.string().uuid().nullable().optional(),
});

export const QUESTION_TYPES = ["single", "multiple", "true_false", "short_text", "long_text", "number", "file"] as const;

export const questionSchema = z.object({
  id: z.string().uuid().optional(),
  type: z.enum(QUESTION_TYPES),
  prompt: z.string().max(20000),
  options: z.array(z.object({ id: z.string().max(40), label: z.string().max(2000) })).max(30).default([]),
  /** single/multiple/true_false : ids d'options ; short_text : réponses acceptées ; number : { value, tolerance } */
  correct: z.any().optional(),
  points: z.number().min(0).max(1000).default(1),
  explanation: z.string().max(5000).nullable().optional(),
  required: z.boolean().default(true),
  attachment_path: z.string().max(500).nullable().optional(),
  attachment_name: z.string().max(300).nullable().optional(),
});

export const FIELD_TYPES = ["short_text", "long_text", "single", "multiple", "dropdown", "number", "date", "email", "scale", "file"] as const;

export const formSchema = z.object({
  course_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(200),
  description: nullableStr(5000),
  status: z.enum(["draft", "published", "closed"]).optional(),
  opens_at: date,
  closes_at: date,
  audience: z.enum(["all", "students", "teachers", "course"]).optional(),
  allow_multiple: z.boolean().optional(),
  allow_edit: z.boolean().optional(),
  is_anonymous: z.boolean().optional(),
});

export const fieldSchema = z.object({
  id: z.string().uuid().optional(),
  type: z.enum(FIELD_TYPES),
  label: z.string().max(2000),
  help: z.string().max(2000).nullable().optional(),
  options: z.array(z.object({ id: z.string().max(40), label: z.string().max(500) })).max(100).default([]),
  required: z.boolean().default(false),
  config: z.record(z.any()).default({}),
});

export const eventSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: nullableStr(5000),
  location: nullableStr(200),
  starts_at: z.string().transform((v) => new Date(v)),
  ends_at: z.string().transform((v) => new Date(v)),
  all_day: z.boolean().optional(),
  color: nullableStr(20),
  type: z.enum(["class", "exam", "deadline", "meeting", "holiday", "other"]).optional(),
  course_id: z.string().uuid().nullable().optional(),
  audience: z.enum(["all", "staff", "course"]).optional(),
  reminder_minutes: z.number().int().min(0).max(10080).nullable().optional(),
});
