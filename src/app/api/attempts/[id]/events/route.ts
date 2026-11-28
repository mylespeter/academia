import { route, forbidden, bad } from "@/lib/api";
import { readForm } from "@/lib/upload-server";
import { sql } from "@/lib/db";
import { loadAttempt } from "@/lib/attempts";
import { finalizeAttempt } from "@/lib/exams";
import { emit } from "@/lib/realtime-server";
import { BUCKET_PRIVATE, uploadFile } from "@/lib/storage";

const VIOLATIONS = new Set(["copy", "cut", "paste", "context_menu", "tab_switch", "blur", "resize", "fullscreen_exit", "shortcut", "camera_denied", "camera_lost", "devtools", "print"]);
const ALLOWED = new Set([...VIOLATIONS, "snapshot", "fullscreen_enter", "start", "resume", "camera_on", "focus"]);

/** Journal de surveillance : infractions anti-triche + captures caméra. */
export const POST = route(async (req, { params, user }) => {
  const { a, isOwner } = await loadAttempt(params.id, user);
  if (!isOwner) throw forbidden();
  if (a.status !== "in_progress") return { closed: true };

  let type = "";
  let detail: unknown = null;
  let snapshot: string | null = null;
  if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
    const form = await readForm(req, user);
    type = String(form.get("type") || "snapshot");
    const f = form.get("file");
    if (f instanceof File) {
      if (f.size > 2 * 1024 * 1024) throw bad("Capture trop lourde");
      snapshot = `proctoring/${params.id}/${Date.now()}.jpg`;
      await uploadFile(BUCKET_PRIVATE, snapshot, await f.arrayBuffer(), "image/jpeg").catch(() => (snapshot = null));
    }
  } else {
    const j = await req.json().catch(() => ({}));
    type = String(j.type || "");
    detail = j.detail ?? null;
  }
  if (!ALLOWED.has(type)) throw bad("Type d'événement inconnu");

  await sql`insert into attempt_events (attempt_id, type, detail, snapshot_path)
            values (${params.id}, ${type}, ${detail ? sql.json(detail as never) : null}, ${snapshot})`;

  let violations = a.violations as number;
  if (VIOLATIONS.has(type)) {
    const [r] = await sql`update exam_attempts set violations = violations + 1 where id = ${params.id} returning violations`;
    violations = r.violations;
  }
  const max = Number((a.settings as { max_violations?: number })?.max_violations || 0);
  let autoSubmitted = false;
  if (max > 0 && violations >= max) {
    await finalizeAttempt(params.id, "violations");
    autoSubmitted = true;
  }
  if (VIOLATIONS.has(type) || autoSubmitted || type === "snapshot") {
    await emit({ scope: "attempts", ids: [params.id], course_id: a.course_id, exam_id: a.exam_id, user_ids: [a.student_id], event: type });
  }
  return { ok: true, violations, max_violations: max, auto_submitted: autoSubmitted };
});

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
