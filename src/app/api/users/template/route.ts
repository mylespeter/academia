import ExcelJS from "exceljs";
import { route } from "@/lib/api";
import { xlsxResponse } from "@/lib/excel";

/** Modèle Excel pour l'import des comptes. */
export const GET = route(async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Comptes");
  ws.columns = [
    { header: "Matricule", key: "matricule", width: 14 },
    { header: "Nom", key: "nom", width: 18 },
    { header: "Postnom", key: "postnom", width: 18 },
    { header: "Prénom", key: "prenom", width: 18 },
    { header: "Email", key: "email", width: 30 },
    { header: "Nom d'utilisateur", key: "username", width: 18 },
    { header: "Rôle", key: "role", width: 12 },
    { header: "Promotion", key: "promotion", width: 14 },
    { header: "Département", key: "dep", width: 18 },
    { header: "Sexe", key: "sexe", width: 8 },
    { header: "Téléphone", key: "tel", width: 16 },
  ];
  ws.addRow(["2024-001", "Kabila", "Mutombo", "Jean", "j.kabila@ecole.cd", "", "etudiant", "L1 Info", "Informatique", "M", "+243 000 000 000"]);
  ws.addRow(["2024-002", "Ngalula", "Tshibola", "Grâce", "g.ngalula@ecole.cd", "", "etudiant", "L1 Info", "Informatique", "F", ""]);
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2A5B" } };
  const buf = await wb.xlsx.writeBuffer();
  return xlsxResponse(buf as ArrayBuffer, "modele-import-comptes.xlsx");
}, ["admin"]);
