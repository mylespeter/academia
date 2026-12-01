"use client";

import { useQuery } from "./use-query";

export interface Course {
  id: string;
  code: string;
  name: string;
  description: string | null;
  credits: number | null;
  hours: number | null;
  academic_year: string | null;
  semester: string | null;
  promotion: string | null;
  color: string;
  is_active: boolean;
  students_count: number;
  assessments_count?: number;
  exams_count?: number;
  teachers: { id: string; name: string; title: string | null; email?: string | null }[];
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  code: string;
  default_max: number;
  color: string;
  sort_order: number;
  usage: number;
}

export interface Assessment {
  id: string;
  course_id: string;
  category_id: string;
  number: number;
  title: string | null;
  label: string;
  max_score: number;
  weight: number;
  held_on: string | null;
  description: string | null;
  is_published: boolean;
  category_name: string;
  category_code: string;
  category_color: string;
  graded_count: number;
  avg_score: number | null;
  exam_id: string | null;
  /** Cotations (2 ou plus) ; vide = une seule cote. */
  criteria?: { id: string; label: string; max_score: number }[];
  /** Évaluation de groupe : groupement auquel elle appartient. */
  grouping_id?: string | null;
  grouping_title?: string | null;
}

export interface UserRow {
  id: string;
  username: string;
  matricule: string | null;
  email: string | null;
  first_name: string;
  middle_name: string;
  last_name: string;
  full_name: string;
  gender: "M" | "F" | null;
  phone: string | null;
  birth_date: string | null;
  address: string | null;
  role: "admin" | "teacher" | "student";
  title: string | null;
  promotion: string | null;
  department: string | null;
  avatar_url: string | null;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  last_seen_at: string | null;
  created_at: string;
  courses_count: number;
  teaching_count: number;
  enrolled?: boolean;
}

/** Cours gérés (admin : tous ; enseignant : les siens ; étudiant : inscrits). */
export function useCourses(scope?: "mine" | "enrolled") {
  return useQuery<Course[]>(`/api/courses${scope ? `?scope=${scope}` : ""}`, { live: ["courses"] });
}

export function useCategories() {
  return useQuery<Category[]>("/api/categories", { live: ["settings"] });
}

export function useAssessments(courseId: string | null) {
  return useQuery<Assessment[]>(courseId ? `/api/courses/${courseId}/assessments` : null, {
    live: ["assessments", "grades"],
    when: (s) => !s.course_id || s.course_id === courseId,
  });
}
