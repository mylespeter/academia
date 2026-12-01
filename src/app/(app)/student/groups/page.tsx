"use client";

import { Users2 } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/layout";
import { EmptyState, Loader } from "@/components/ui/feedback";
import { MyGroupRow, type MyGroup } from "@/components/groups/widgets";
import { useQuery } from "@/hooks/use-query";

/** Étudiant : mes groupes de travail (tous cours confondus). */
export default function MyGroupsPage() {
  const { data } = useQuery<MyGroup[]>("/api/groups?mine=1", { live: ["groups"] });
  return (
    <>
      <PageHeader title="Mes groupes" count={data?.length} description="Vos groupes de travail, leur bureau et les rencontres convoquées par votre chef." />
      <Card>
        {!data ? (
          <Loader label="Chargement des groupes…" className="py-16" />
        ) : !data.length ? (
          <EmptyState icon={<Users2 className="h-5 w-5" />} title="Aucun groupe pour l'instant" description="Quand un enseignant répartit votre cours en groupes, le vôtre apparaît ici." />
        ) : (
          <div className="divide-y divide-line">
            {data.map((g) => (
              <MyGroupRow key={g.id} g={g} />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
