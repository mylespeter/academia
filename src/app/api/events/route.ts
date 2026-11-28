import { route, body, bad, assertCourse, isStaff, managedCourseIds } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { eventSchema } from "@/lib/schemas";
import { notify, courseStudentIds } from "@/lib/notify";

const NIL = "00000000-0000-0000-0000-000000000000";

/** Événements du calendrier + examens et échéances de formulaires (virtuels). */
export const GET = route(async (req, { user }) => {
  const p = req.nextUrl.searchParams;
  const from = new Date(p.get("from") || Date.now() - 31 * 864e5);
  const to = new Date(p.get("to") || Date.now() + 62 * 864e5);
  if (isNaN(+from) || isNaN(+to)) throw bad("Période invalide");

  let courseIds: string[];
  if (user.role === "student") courseIds = (await sql`select course_id from enrollments where student_id = ${user.id}`).map((r) => r.course_id);
  else courseIds = (await managedCourseIds(user)) ?? (await sql`select id from courses`).map((r) => r.id);
  const list = courseIds.length ? courseIds : [NIL];
  const staff = isStaff(user);

  const events = await sql`
    select e.id, e.title, e.description, e.location, e.starts_at, e.ends_at, e.all_day, e.color, e.type, e.course_id, e.audience,
           e.reminder_minutes, e.created_by, c.code as course_code, c.name as course_name, c.color as course_color,
           u.first_name || ' ' || u.last_name as author_name
    from events e left join courses c on c.id = e.course_id left join users u on u.id = e.created_by
    where e.starts_at < ${to} and e.ends_at > ${from}
      and (
        e.audience = 'all'
        ${staff ? sql`or e.audience = 'staff'` : sql``}
        or (e.audience = 'course' and e.course_id in ${sql(list)})
        or e.created_by = ${user.id}
        ${user.role === "admin" ? sql`or true` : sql``}
      )
    order by e.starts_at`;

  const exams = await sql`
    select x.id, x.title, x.starts_at, coalesce(x.ends_at, x.starts_at + make_interval(mins => coalesce(x.duration_minutes, 60))) as ends_at,
           x.status, x.course_id, c.code as course_code, c.name as course_name, c.color as course_color, x.duration_minutes
    from exams x join courses c on c.id = x.course_id
    where x.starts_at is not null and x.course_id in ${sql(list)} ${staff ? sql`` : sql`and x.status <> 'draft'`}
      and x.starts_at < ${to} and coalesce(x.ends_at, x.starts_at) > ${from}`;

  const forms = await sql`
    select f.id, f.title, f.closes_at, f.course_id, c.code as course_code, c.color as course_color, f.audience
    from forms f left join courses c on c.id = f.course_id
    where f.closes_at is not null and f.status <> 'draft' and f.closes_at between ${from} and ${to}
      and (f.course_id is null or f.course_id in ${sql(list)})
      ${user.role === "student" ? sql`and f.audience in ('all','students','course')` : sql``}`;

  return [
    ...events.map((e) => ({ ...e, source: "event", editable: user.role === "admin" || e.created_by === user.id || (staff && e.course_id && courseIds.includes(e.course_id)) })),
    ...exams.map((x) => ({
      id: `exam-${x.id}`,
      title: x.title,
      description: x.duration_minutes ? `Durée : ${x.duration_minutes} min` : null,
      starts_at: x.starts_at,
      ends_at: x.ends_at,
      all_day: false,
      color: x.course_color,
      type: "exam",
      course_id: x.course_id,
      course_code: x.course_code,
      course_name: x.course_name,
      source: "exam",
      link: staff ? `/dashboard/exams/${x.id}` : `/student/exams/${x.id}`,
      editable: false,
    })),
    ...forms.map((f) => ({
      id: `form-${f.id}`,
      title: `Échéance : ${f.title}`,
      starts_at: new Date(new Date(f.closes_at).getTime() - 30 * 60000),
      ends_at: f.closes_at,
      all_day: false,
      color: "#ea580c",
      type: "deadline",
      course_id: f.course_id,
      course_code: f.course_code,
      source: "form",
      link: `/forms/${f.id}`,
      editable: false,
    })),
  ];
});

export const POST = route(async (req, { user }) => {
  const d = await body(req, eventSchema);
  if (d.ends_at < d.starts_at) throw bad("La fin doit être après le début");
  if (d.course_id) await assertCourse(user, d.course_id);
  const audience = d.audience ?? (d.course_id ? "course" : "all");
  const [e] = await sql`
    insert into events ${sql({
      title: d.title,
      description: d.description ?? null,
      location: d.location ?? null,
      starts_at: d.starts_at,
      ends_at: d.ends_at,
      all_day: d.all_day ?? false,
      color: d.color ?? null,
      type: d.type ?? "other",
      course_id: d.course_id ?? null,
      audience,
      reminder_minutes: d.reminder_minutes ?? null,
      created_by: user.id,
    })}
    returning id`;
  if (d.course_id && audience === "course") {
    await notify(await courseStudentIds(d.course_id), {
      title: `Nouvel événement : ${d.title}`,
      body: d.starts_at.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }),
      link: "/calendar",
      type: "event",
    });
  }
  await emit({ scope: "events", ids: [e.id], course_id: d.course_id ?? null });
  return { id: e.id };
}, ["teacher"]);
