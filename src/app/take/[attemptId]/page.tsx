import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { TakeExam } from "./take-exam";

export const dynamic = "force-dynamic";

export default async function TakePage({ params }: { params: Promise<{ attemptId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { attemptId } = await params;
  return <TakeExam attemptId={attemptId} studentName={user.full_name} />;
}
