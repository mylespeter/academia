import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { fieldSchema } from "@/lib/schemas";
import { assertEditable } from "@/lib/forms";

export const PUT = route(async (req, { params, user }) => {
  await assertEditable(user, params.id);
  const { fields } = await body(req, z.object({ fields: z.array(fieldSchema).max(200) }));
  await sql.begin(async (tx) => {
    const keep = fields.filter((f) => f.id).map((f) => f.id!);
    if (keep.length) await tx`delete from form_fields where form_id = ${params.id} and id not in ${tx(keep)}`;
    else await tx`delete from form_fields where form_id = ${params.id}`;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      const vals = {
        form_id: params.id,
        position: i,
        type: f.type,
        label: f.label,
        help: f.help ?? null,
        options: tx.json(f.options as never),
        required: f.required,
        config: tx.json(f.config as never),
      };
      if (f.id) {
        const r = await tx`update form_fields set ${tx(vals as never)} where id = ${f.id} and form_id = ${params.id} returning id`;
        if (!r.length) await tx`insert into form_fields ${tx({ ...vals, id: f.id } as never)}`;
      } else await tx`insert into form_fields ${tx(vals as never)}`;
    }
  });
  await emit({ scope: "forms", ids: [params.id] });
  return { ok: true };
}, ["teacher"]);
