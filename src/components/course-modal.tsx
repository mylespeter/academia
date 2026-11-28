"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import type { Course, UserRow } from "@/hooks/use-data";
import { useUser } from "@/components/shell/app-shell";

const COLORS = ["#0b2a5b", "#1d4ed8", "#2563eb", "#0891b2", "#059669", "#16a34a", "#7c3aed", "#db2777", "#ea580c", "#ca8a04"];

export function CourseModal({ open, onClose, course, onSaved }: { open: boolean; onClose: () => void; course?: Course | null; onSaved?: (id: string) => void }) {
  const toast = useToast();
  const me = useUser();
  const { data: staff } = useQuery<UserRow[]>(open && me.role === "admin" ? "/api/users?role=teacher" : null);
  const [f, setF] = useState({
    code: "",
    name: "",
    description: "",
    credits: "",
    hours: "",
    academic_year: "",
    semester: "",
    promotion: "",
    color: COLORS[1],
    teacher_ids: [] as string[],
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF(
      course
        ? {
            code: course.code,
            name: course.name,
            description: course.description || "",
            credits: course.credits?.toString() || "",
            hours: course.hours?.toString() || "",
            academic_year: course.academic_year || "",
            semester: course.semester || "",
            promotion: course.promotion || "",
            color: course.color,
            teacher_ids: course.teachers.map((t) => t.id),
          }
        : { code: "", name: "", description: "", credits: "", hours: "", academic_year: "", semester: "", promotion: "", color: COLORS[1], teacher_ids: [] }
    );
  }, [open, course]);

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        code: f.code,
        name: f.name,
        description: f.description || null,
        credits: f.credits ? Number(f.credits) : null,
        hours: f.hours ? Number(f.hours) : null,
        academic_year: f.academic_year || null,
        semester: f.semester || null,
        promotion: f.promotion || null,
        color: f.color,
      };
      let id = course?.id;
      if (course) await api(`/api/courses/${course.id}`, { method: "PATCH", body });
      else id = (await api<{ id: string }>("/api/courses", { body: { ...body, teacher_ids: f.teacher_ids } })).id;
      if (course && me.role === "admin") await api(`/api/courses/${course.id}/teachers`, { method: "PUT", body: { user_ids: f.teacher_ids } });
      toast.success(course ? "Cours mis à jour" : "Cours créé");
      onSaved?.(id!);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={course ? "Configurer le cours" : "Nouveau cours"}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={saving} onClick={save}>
            {course ? "Enregistrer" : "Créer le cours"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Code" required className="sm:col-span-1">
          <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="INF101" />
        </Field>
        <Field label="Intitulé" required className="sm:col-span-3">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Algorithmique et programmation" />
        </Field>
        <Field label="Description" className="sm:col-span-4">
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Objectifs, contenu, modalités d'évaluation…" />
        </Field>
        <Field label="Crédits">
          <Input type="number" value={f.credits} onChange={(e) => setF({ ...f, credits: e.target.value })} />
        </Field>
        <Field label="Volume horaire">
          <Input type="number" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />
        </Field>
        <Field label="Année académique">
          <Input value={f.academic_year} onChange={(e) => setF({ ...f, academic_year: e.target.value })} placeholder="2026-2027" />
        </Field>
        <Field label="Semestre">
          <Input value={f.semester} onChange={(e) => setF({ ...f, semester: e.target.value })} placeholder="S1" />
        </Field>
        <Field label="Promotion" className="sm:col-span-2">
          <Input value={f.promotion} onChange={(e) => setF({ ...f, promotion: e.target.value })} placeholder="L1 Informatique" />
        </Field>
        <Field label="Couleur" className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button key={c} onClick={() => setF({ ...f, color: c })} className={cn("h-7 w-7 rounded-full ring-offset-2 ring-offset-surface", f.color === c && "ring-2 ring-brand-500")} style={{ background: c }} />
            ))}
          </div>
        </Field>
        {me.role === "admin" && (
          <Field label="Enseignant(s)" className="sm:col-span-4">
            <div className="flex flex-wrap gap-1.5">
              {(staff || []).map((t) => {
                const on = f.teacher_ids.includes(t.id);
                return (
                  <button key={t.id} onClick={() => setF({ ...f, teacher_ids: on ? f.teacher_ids.filter((x) => x !== t.id) : [...f.teacher_ids, t.id] })}>
                    <Badge tone={on ? "navy" : "gray"}>
                      {t.title ? `${t.title} ` : ""}
                      {t.first_name} {t.last_name}
                    </Badge>
                  </button>
                );
              })}
              {staff && !staff.length && <p className="text-xs text-muted">Aucun enseignant. Créez d&apos;abord des comptes « Enseignant ».</p>}
            </div>
          </Field>
        )}
      </div>
    </Modal>
  );
}
