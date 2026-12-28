import ExcelJS from "exceljs";
import { formatBenefitDate, todayInArgentina } from "./eventBenefits";
import { groupProgress, type GroupAdminData } from "./groupBenefits";
import { downloadBlob } from "./liquidacionesExcel";

export interface ReportOptions {
  includePending?: boolean;
  includeEmail?: boolean;
}

/** Only named columns go to the organizer. The draw and rejected entries stay private. */
export function buildGroupBenefitWorkbook(data: GroupAdminData, options: ReportOptions = {}) {
  const { rules } = data;
  if (!rules) throw new Error("Primero guardá las reglas de la carrera.");
  const validated = data.entries.filter((row) => row.status === "validada");
  const pending = options.includePending ? data.entries.filter((row) => row.status === "pendiente") : [];
  if (!validated.length && !pending.length) throw new Error("No hay inscripciones para exportar.");

  const progress = groupProgress(rules, validated.length);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Ciclismo Reybaud";
  const sheet = workbook.addWorksheet("Inscriptos", {
    views: [{ state: "frozen", ySplit: 6 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:6" },
  });
  const columns = ["N.º", "Apellido", "Nombre", "Distancia", "Referencia", "Estado"];
  if (options.includeEmail) columns.push("Correo electrónico");
  const widths = [7, 24, 24, 18, 25, 21, 38];
  columns.forEach((_, i) => { sheet.getColumn(i + 1).width = widths[i]; });
  const title = (text: string, dark = false) => {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, columns.length);
    row.height = dark ? 29 : 21;
    const cell = row.getCell(1);
    cell.font = { name: "Calibri", size: dark ? 14 : 11, bold: dark, color: { argb: dark ? "FFFFFFFF" : "FF212121" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: dark ? "FF202020" : "FFF4F4F4" } };
    cell.alignment = { vertical: "middle", indent: 1, shrinkToFit: true };
  };
  title(`Ciclismo Reybaud  ·  ${data.event_title}`, true);
  title([`Fecha de la carrera: ${formatBenefitDate(data.event_date) || "A confirmar"}`, `Listado al ${formatBenefitDate(todayInArgentina())}`].join("     |     "));
  title(`Corredores: ${validated.length + pending.length}     |     Inscripciones validadas: ${validated.length}${pending.length ? `     |     Pendientes de validar (sin sumar): ${pending.length}` : ""}`);
  title(`Inscripciones pagas por grupo: ${rules.paid_per_block}     |     Liberados por grupo: ${rules.spots_per_block}     |     Grupos completos: ${Math.floor(validated.length / rules.paid_per_block)}`);
  title(`Liberados según inscripciones validadas: ${progress.earned}     |     Ya otorgados: ${rules.granted}     |     Por confirmar: ${progress.pending}`);
  const head = sheet.addRow(columns);
  head.height = 23;
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF171717" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF99950" } };
    cell.alignment = { vertical: "middle" };
  });
  // ExcelJS serializes primitive strings as text, including references beginning with '=' or zeros.
  [...validated, ...pending].forEach((entry, i) => {
    const row = sheet.addRow([
      i + 1, entry.apellido, entry.nombre, entry.distance ?? "", entry.reference ?? "",
      entry.status === "validada" ? "Validada" : "Por validar",
      ...(options.includeEmail ? [entry.email ?? ""] : []),
    ]);
    row.alignment = { vertical: "middle", wrapText: true };
    if (entry.status === "pendiente") {
      row.getCell(6).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFEDC6" } };
    }
  });
  sheet.autoFilter = { from: { row: head.number, column: 1 }, to: { row: sheet.rowCount, column: columns.length } };
  return workbook;
}

export async function downloadGroupBenefitReport(data: GroupAdminData, options: ReportOptions) {
  const workbook = buildGroupBenefitWorkbook(data, options);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const title = data.event_title.replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 80);
  downloadBlob(blob, `Reybaud_${title}_Inscriptos_${todayInArgentina()}.xlsx`);
}
