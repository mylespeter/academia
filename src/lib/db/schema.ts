/**
 * Schéma complet de la base de données.
 * Exécuté automatiquement par l'application (voir ./index.ts → ensureSchema)
 * au premier accès à la base : aucune action manuelle dans Supabase.
 * Toutes les instructions sont idempotentes (if not exists / or replace).
 */
export const SCHEMA_VERSION = 12;

export const SCHEMA_SQL = /* sql */ `
-- ═══════════════════════ Fonctions utilitaires ═══════════════════════
create or replace function app_set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create table if not exists app_meta (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

-- ═══════════════════════ Utilisateurs & sessions ═══════════════════════
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  matricule text,
  email text,
  password_hash text not null,
  first_name text not null default '',
  middle_name text not null default '',
  last_name text not null default '',
  full_name text generated always as (
    trim(both ' ' from (coalesce(last_name,'') || ' ' || coalesce(middle_name,'') || ' ' || coalesce(first_name,'')))
  ) stored,
  gender text check (gender in ('M','F')),
  phone text,
  birth_date date,
  address text,
  role text not null default 'student' check (role in ('admin','teacher','student')),
  title text,
  promotion text,
  department text,
  avatar_path text,
  bio text,
  is_active boolean not null default true,
  must_change_password boolean not null default false,
  failed_logins int not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  last_seen_at timestamptz,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists users_username_uq on users (lower(username));
create unique index if not exists users_email_uq on users (lower(email)) where email is not null;
create unique index if not exists users_matricule_uq on users (lower(matricule)) where matricule is not null;
create index if not exists users_role_idx on users (role);
create index if not exists users_promotion_idx on users (promotion);
drop trigger if exists users_updated_at on users;
create trigger users_updated_at before update on users for each row execute function app_set_updated_at();

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  user_agent text,
  ip text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ═══════════════════════ Cours ═══════════════════════
create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  description text,
  credits numeric(5,2),
  hours int,
  academic_year text,
  semester text,
  promotion text,
  color text not null default '#1d4ed8',
  is_active boolean not null default true,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists courses_code_uq on courses (lower(code));
drop trigger if exists courses_updated_at on courses;
create trigger courses_updated_at before update on courses for each row execute function app_set_updated_at();

create table if not exists course_teachers (
  course_id uuid not null references courses(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null default 'titulaire',
  created_at timestamptz not null default now(),
  primary key (course_id, user_id)
);
create index if not exists course_teachers_user_idx on course_teachers (user_id);

create table if not exists enrollments (
  course_id uuid not null references courses(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (course_id, student_id)
);
create index if not exists enrollments_student_idx on enrollments (student_id);

-- ═══════════════════════ Cotes ═══════════════════════
-- Type de cote : Interrogation, TD, TP, Examen… (formalisé et réutilisable)
create table if not exists grade_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null,
  default_max numeric(8,2) not null default 10,
  color text not null default '#2563eb',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists grade_categories_code_uq on grade_categories (lower(code));

-- Une évaluation = (cours, type, numéro) avec son maxima : ex. "Interrogation N°2 /10"
create table if not exists assessments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  category_id uuid not null references grade_categories(id) on delete restrict,
  number int not null default 1 check (number > 0),
  title text,
  max_score numeric(8,2) not null check (max_score > 0),
  weight numeric(6,2) not null default 1,
  held_on date,
  description text,
  is_published boolean not null default true,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, category_id, number)
);
create index if not exists assessments_course_idx on assessments (course_id);
drop trigger if exists assessments_updated_at on assessments;
create trigger assessments_updated_at before update on assessments for each row execute function app_set_updated_at();

create table if not exists grades (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  score numeric(8,2),
  is_absent boolean not null default false,
  comment text,
  source text not null default 'manual' check (source in ('manual','exam','import')),
  entered_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_id, student_id)
);
create index if not exists grades_student_idx on grades (student_id);
create index if not exists grades_updated_idx on grades (updated_at desc);

create or replace function app_grade_check() returns trigger language plpgsql as $$
declare m numeric;
begin
  select max_score into m from assessments where id = new.assessment_id;
  if new.is_absent then new.score := null; end if;
  if new.score is not null and (new.score < 0 or new.score > m) then
    raise exception 'La cote % est hors limites (maxima %)', new.score, m using errcode = '22003';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists grades_check on grades;
create trigger grades_check before insert or update on grades for each row execute function app_grade_check();

create table if not exists grade_history (
  id bigserial primary key,
  grade_id uuid,
  assessment_id uuid not null,
  student_id uuid not null,
  old_score numeric(8,2),
  new_score numeric(8,2),
  old_absent boolean,
  new_absent boolean,
  action text not null,
  source text,
  changed_by uuid references users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists grade_history_assessment_idx on grade_history (assessment_id, changed_at desc);

create or replace function app_grade_audit() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into grade_history (grade_id, assessment_id, student_id, old_score, new_score, old_absent, new_absent, action, source, changed_by)
    values (new.id, new.assessment_id, new.student_id, null, new.score, null, new.is_absent, 'create', new.source, new.entered_by);
    return new;
  elsif tg_op = 'UPDATE' then
    if new.score is distinct from old.score or new.is_absent is distinct from old.is_absent then
      insert into grade_history (grade_id, assessment_id, student_id, old_score, new_score, old_absent, new_absent, action, source, changed_by)
      values (new.id, new.assessment_id, new.student_id, old.score, new.score, old.is_absent, new.is_absent, 'update', new.source, new.entered_by);
    end if;
    return new;
  else
    insert into grade_history (grade_id, assessment_id, student_id, old_score, new_score, old_absent, new_absent, action, source, changed_by)
    values (old.id, old.assessment_id, old.student_id, old.score, null, old.is_absent, null, 'delete', old.source, null);
    return old;
  end if;
end $$;
drop trigger if exists grades_audit on grades;
create trigger grades_audit after insert or update or delete on grades for each row execute function app_grade_audit();

-- ═══════════════════════ Examens / tests ═══════════════════════
create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  title text not null,
  description text,
  instructions text,
  status text not null default 'draft' check (status in ('draft','published','closed')),
  starts_at timestamptz,
  ends_at timestamptz,
  duration_minutes int check (duration_minutes is null or duration_minutes > 0),
  max_attempts int not null default 1 check (max_attempts > 0),
  shuffle_questions boolean not null default false,
  shuffle_options boolean not null default false,
  partial_credit boolean not null default false,
  show_results text not null default 'immediate' check (show_results in ('immediate','after_close','never')),
  show_correct_answers boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  assessment_id uuid references assessments(id) on delete set null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists exams_course_idx on exams (course_id);
drop trigger if exists exams_updated_at on exams;
create trigger exams_updated_at before update on exams for each row execute function app_set_updated_at();

create table if not exists exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  position int not null default 0,
  type text not null check (type in ('single','multiple','true_false','short_text','long_text','number','file')),
  prompt text not null default '',
  options jsonb not null default '[]'::jsonb,
  correct jsonb,
  points numeric(8,2) not null default 1 check (points >= 0),
  explanation text,
  required boolean not null default true,
  attachment_path text,
  attachment_name text,
  created_at timestamptz not null default now()
);
create index if not exists exam_questions_exam_idx on exam_questions (exam_id, position);

create table if not exists exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  attempt_no int not null default 1,
  status text not null default 'in_progress' check (status in ('in_progress','submitted','pending_review','graded')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  auto_score numeric(8,2),
  manual_score numeric(8,2),
  score numeric(8,2),
  max_score numeric(8,2),
  violations int not null default 0,
  question_order jsonb,
  submit_reason text,
  ip text,
  user_agent text,
  graded_by uuid references users(id) on delete set null,
  graded_at timestamptz,
  unique (exam_id, student_id, attempt_no)
);
create index if not exists exam_attempts_exam_idx on exam_attempts (exam_id);
create index if not exists exam_attempts_student_idx on exam_attempts (student_id);

create table if not exists exam_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references exam_attempts(id) on delete cascade,
  question_id uuid not null references exam_questions(id) on delete cascade,
  answer jsonb,
  file_path text,
  file_name text,
  is_correct boolean,
  auto_points numeric(8,2),
  manual_points numeric(8,2),
  feedback text,
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create table if not exists attempt_events (
  id bigserial primary key,
  attempt_id uuid not null references exam_attempts(id) on delete cascade,
  type text not null,
  detail jsonb,
  snapshot_path text,
  created_at timestamptz not null default now()
);
create index if not exists attempt_events_attempt_idx on attempt_events (attempt_id, created_at);

-- ═══════════════════════ Formulaires ═══════════════════════
create table if not exists forms (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'draft' check (status in ('draft','published','closed')),
  opens_at timestamptz,
  closes_at timestamptz,
  audience text not null default 'students' check (audience in ('all','students','teachers','course')),
  allow_multiple boolean not null default false,
  allow_edit boolean not null default true,
  is_anonymous boolean not null default false,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists forms_updated_at on forms;
create trigger forms_updated_at before update on forms for each row execute function app_set_updated_at();

create table if not exists form_fields (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references forms(id) on delete cascade,
  position int not null default 0,
  type text not null check (type in ('short_text','long_text','single','multiple','dropdown','number','date','email','scale','file')),
  label text not null default '',
  help text,
  options jsonb not null default '[]'::jsonb,
  required boolean not null default false,
  config jsonb not null default '{}'::jsonb
);
create index if not exists form_fields_form_idx on form_fields (form_id, position);

create table if not exists form_responses (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references forms(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists form_responses_form_idx on form_responses (form_id);
create index if not exists form_responses_user_idx on form_responses (user_id);

-- ═══════════════════════ Documents ═══════════════════════
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  file_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  course_id uuid references courses(id) on delete cascade,
  exam_id uuid references exams(id) on delete cascade,
  visibility text not null default 'course' check (visibility in ('public','course','staff','private')),
  owner_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists documents_course_idx on documents (course_id);
create index if not exists documents_exam_idx on documents (exam_id);
create index if not exists documents_owner_idx on documents (owner_id);

-- ═══════════════════════ Calendrier ═══════════════════════
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  location text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  color text,
  type text not null default 'other' check (type in ('class','exam','deadline','meeting','holiday','other')),
  course_id uuid references courses(id) on delete cascade,
  audience text not null default 'all' check (audience in ('all','staff','course')),
  reminder_minutes int,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at)
);
create index if not exists events_range_idx on events (starts_at, ends_at);
drop trigger if exists events_updated_at on events;
create trigger events_updated_at before update on events for each row execute function app_set_updated_at();

-- ═══════════════════════ Notifications & journal ═══════════════════════
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null default 'info',
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists activity_log (
  id bigserial primary key,
  actor_id uuid references users(id) on delete set null,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_log_created_idx on activity_log (created_at desc);

-- ═══════════════════════ v4 : fiche de cotation, applications ═══════════════════════
-- Choix des colonnes de la fiche de cotation (évaluations et tests passés sur l'app)
alter table assessments add column if not exists include_in_sheet boolean not null default true;
alter table exams add column if not exists include_in_sheet boolean not null default true;
-- Maxima par défaut : 10
alter table grade_categories alter column default_max set default 10;
update grade_categories set default_max = 10 where code in ('PRJ','EX') and default_max = 20;

-- v6 : hachage des mots de passe dans Postgres (pgcrypto, déjà présent sur Supabase)
do $$ begin
  create extension if not exists pgcrypto;
exception when others then
  raise notice 'pgcrypto indisponible : le hachage restera côté serveur';
end $$;

-- v5 : nettoyage des notifications non lues en double (on garde la plus récente)
delete from notifications n
using notifications m
where n.read_at is null and m.read_at is null
  and n.user_id = m.user_id and n.title = m.title
  and n.link is not distinct from m.link
  and (n.created_at, n.id::text) < (m.created_at, m.id::text);

-- Applications activables par promotion (le catalogue est défini dans le code : lib/apps.ts)
create table if not exists app_access (
  app_key text not null,
  promotion text not null,
  enabled boolean not null default true,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (app_key, promotion)
);
-- État sauvegardé d'une application pour un utilisateur (ex. fichiers de l'invite de commandes)
create table if not exists app_state (
  user_id uuid not null references users(id) on delete cascade,
  app_key text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, app_key)
);

-- ═══════════════════════ Groupes de travail (v7) ═══════════════════════
-- Un « groupement » = une répartition des étudiants d'un cours en groupes
create table if not exists work_groupings (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  title text not null,
  description text,
  group_size int not null check (group_size between 1 and 500),
  name_pattern text not null default 'Groupe {n}',
  skip int not null default 0 check (skip between 0 and 50),
  order_by text not null default 'name' check (order_by in ('name','matricule','random')),
  remainder text not null default 'spread' check (remainder in ('spread','last')),
  is_published boolean not null default true,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_groupings_course_idx on work_groupings (course_id);

create table if not exists work_groups (
  id uuid primary key default gen_random_uuid(),
  grouping_id uuid not null references work_groupings(id) on delete cascade,
  name text not null,
  position int not null default 0,
  leader_id uuid references users(id) on delete set null,
  deputy_id uuid references users(id) on delete set null,
  secretary_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists work_groups_grouping_idx on work_groups (grouping_id, position);

create table if not exists work_group_members (
  group_id uuid not null references work_groups(id) on delete cascade,
  grouping_id uuid not null references work_groupings(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  position int not null default 0,
  primary key (group_id, student_id),
  unique (grouping_id, student_id)
);
create index if not exists work_group_members_student_idx on work_group_members (student_id);

-- Mots du bureau (chef, sous-chef, secrétaire) aux membres
create table if not exists work_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references work_groups(id) on delete cascade,
  author_id uuid references users(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists work_group_messages_idx on work_group_messages (group_id, created_at desc);

-- Rencontres convoquées par le chef, avec réponses et appel
create table if not exists work_group_meetings (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references work_groups(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  duration_minutes int not null default 60 check (duration_minutes between 5 and 1440),
  location text,
  note text,
  status text not null default 'planned' check (status in ('planned','done','cancelled')),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_group_meetings_idx on work_group_meetings (group_id, starts_at);

create table if not exists work_group_attendance (
  meeting_id uuid not null references work_group_meetings(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  rsvp text check (rsvp in ('yes','no','maybe')),
  present boolean,
  updated_at timestamptz not null default now(),
  primary key (meeting_id, student_id)
);

-- ═══════════════════════ Tests « d'abord dans le navigateur » (v8) ═══════════════════════
-- La copie complète arrive au dépôt ; si elle arrive après l'heure limite, elle est acceptée et marquée en retard.
alter table exam_attempts add column if not exists late_seconds int;
alter table exam_attempts add column if not exists client_copy_at timestamptz;
alter table exam_attempts add column if not exists last_sync_at timestamptz;

-- ═══════════════════════ Plusieurs cotations par évaluation (v9) ═══════════════════════
-- Sans cotation : une seule cote (comportement par défaut). Avec cotations : la cote de l'évaluation
-- (table grades) est la somme des cotations de l'étudiant, et le maxima la somme des maxima.
create table if not exists assessment_criteria (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references assessments(id) on delete cascade,
  label text not null,
  max_score numeric(8,2) not null check (max_score > 0),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists assessment_criteria_idx on assessment_criteria (assessment_id, position);

create table if not exists grade_parts (
  criterion_id uuid not null references assessment_criteria(id) on delete cascade,
  assessment_id uuid not null references assessments(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  score numeric(8,2) not null check (score >= 0),
  entered_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (criterion_id, student_id)
);
create index if not exists grade_parts_assessment_idx on grade_parts (assessment_id, student_id);

-- Un groupement peut être créé pour une évaluation précise (évaluation de groupe)
alter table work_groupings add column if not exists assessment_id uuid references assessments(id) on delete set null;
create index if not exists work_groupings_assessment_idx on work_groupings (assessment_id);

-- ═══════════════════════ Évaluations de groupe (v10) ═══════════════════════
-- Un groupement a ses propres évaluations (cases de cote = assessment_criteria) ; elles restent
-- des évaluations du cours (fiche de cotation, moyennes, cotes des étudiants).
alter table assessments add column if not exists grouping_id uuid references work_groupings(id) on delete set null;
create index if not exists assessments_grouping_idx on assessments (grouping_id);
update assessments a set grouping_id = w.id from work_groupings w where w.assessment_id = a.id and a.grouping_id is null;

-- ═══════════════════════ Pondération par type d'évaluation (v11) ═══════════════════════
-- Ex. TD & TP 15 %, Interrogation 20 %, Exposés 15 %, Examens 50 % : change le total de la fiche.
-- category_key = id du type (grade_categories) ou « exam » pour les tests en ligne.
create table if not exists course_weights (
  course_id uuid not null references courses(id) on delete cascade,
  category_key text not null,
  percent numeric(5,2) not null check (percent >= 0 and percent <= 100),
  primary key (course_id, category_key)
);

-- ═══════════════════════ Notifications push (v12) ═══════════════════════
-- Un abonnement par appareil (navigateur) qui a accepté les notifications.
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user_idx on push_subscriptions (user_id);

-- ═══════════════════════ Sécurité : RLS ═══════════════════════
-- L'app se connecte avec le rôle propriétaire (bypass RLS). On active RLS
-- sans aucune policy pour que la clé "anon" publique ne puisse RIEN lire
-- via l'API REST de Supabase.
do $$
declare t text;
begin
  foreach t in array array['app_meta','users','sessions','password_resets','settings','courses','course_teachers',
    'enrollments','grade_categories','assessments','grades','grade_history','exams','exam_questions','exam_attempts',
    'exam_answers','attempt_events','forms','form_fields','form_responses','documents','events','notifications','activity_log',
    'app_access','app_state','work_groupings','work_groups','work_group_members','work_group_messages',
    'work_group_meetings','work_group_attendance','assessment_criteria','grade_parts','course_weights','push_subscriptions']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- ═══════════════════════ Données initiales ═══════════════════════
insert into grade_categories (name, code, default_max, color, sort_order) values
  ('Interrogation', 'INT', 10, '#2563eb', 1),
  ('Travaux dirigés', 'TD', 10, '#0891b2', 2),
  ('Travaux pratiques', 'TP', 10, '#16a34a', 3),
  ('Devoir', 'DEV', 10, '#7c3aed', 4),
  ('Projet', 'PRJ', 10, '#ea580c', 5),
  ('Examen', 'EX', 10, '#0b2a5b', 6)
on conflict do nothing;

insert into settings (key, value) values
  ('school', '{"name":"Academia","short_name":"Academia","academic_year":"2026-2027","email_domain":"","pass_mark":50,"grade_scale":10}'::jsonb),
  ('security', '{"default_password":"Etudiant@2026","max_failed_logins":8,"lock_minutes":15}'::jsonb)
on conflict (key) do nothing;
`;

/** Compte administrateur initial (créé uniquement s'il n'existe pas). */
export const SEED_ADMIN = {
  username: "peter",
  first_name: "Peter",
  last_name: "Nzana",
  matricule: "ADM123",
  email: "peternzana@outlook.fr",
  password: "Admin@1234",
};
