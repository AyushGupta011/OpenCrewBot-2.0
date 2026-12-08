import ExcelJS from "exceljs";
import { InputError } from "./errors";

export interface DataAnalysisResult {
  fileName: string;
  rowCount: number;
  columns: string[];
  statistics: { column: string; count: number; sum: number; mean: number; min: number; max: number }[];
  groups: { label: string; count: number; value: number }[];
  chart: { title: string; labels: string[]; values: number[] };
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted && char === '"' && input[i + 1] === '"') { value += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (!quoted && char === ",") { row.push(value); value = ""; }
    else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(value); value = "";
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
    } else value += char;
  }
  row.push(value);
  if (row.some((cell) => cell.trim())) rows.push(row);
  if (quoted) throw new InputError("The CSV file ends inside a quoted cell.");
  return rows;
}

async function spreadsheetRows(fileName: string, bytes: Buffer): Promise<unknown[][]> {
  if (/\.csv$/i.test(fileName)) return parseCsv(bytes.toString("utf8"));
  if (!/\.xlsx$/i.test(fileName)) throw new InputError("Use a .csv or .xlsx file.");
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as never);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new InputError("The workbook does not contain a worksheet.");
    const rows: unknown[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => rows.push((row.values as unknown[]).slice(1)));
    return rows;
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError("The XLSX file could not be read. Check that it is a valid unencrypted workbook.");
  }
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    const row = value as { result?: unknown; text?: unknown; richText?: { text?: string }[] };
    if (row.result !== undefined) return scalar(row.result);
    if (Array.isArray(row.richText)) return row.richText.map((part) => part.text ?? "").join("");
    if (row.text !== undefined) return String(row.text);
  }
  return String(value).trim();
}

function numeric(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(/[$,£€%]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export async function analyzeSpreadsheet(input: { fileName: string; contentBase64: string; groupBy?: string; valueColumn?: string }): Promise<DataAnalysisResult> {
  if (input.contentBase64.length > 7_000_000) throw new InputError("The encoded file is too large. Use a file under 5 MB.");
  const fileName = input.fileName.replace(/[\\/\0]/g, "_").slice(0, 120) || "data.csv";
  const rows = await spreadsheetRows(fileName, Buffer.from(input.contentBase64, "base64"));
  if (rows.length < 2) throw new InputError("The spreadsheet needs a header row and at least one data row.");
  if (rows.length > 50_001) throw new InputError("This analysis accepts up to 50,000 data rows.");
  const headers = rows[0].map((cell, index) => scalar(cell) || `Column ${index + 1}`);
  const records = rows.slice(1).map((row) => Object.fromEntries(headers.map((header, index) => [header, scalar(row[index])]))).filter((row) => Object.values(row).some(Boolean));
  if (!records.length) throw new InputError("No non-empty data rows were found.");
  const numericColumns = headers.filter((header) => records.filter((row) => numeric(String(row[header] ?? "")) !== null).length > 0);
  if (!numericColumns.length) throw new InputError("No numeric columns were found to summarize.");
  const statistics = numericColumns.map((column) => {
    const values = records.map((row) => numeric(String(row[column] ?? ""))).filter((value): value is number => value !== null);
    const sum = values.reduce((total, value) => total + value, 0);
    const minimum = values.reduce((current, value) => Math.min(current, value), Number.POSITIVE_INFINITY);
    const maximum = values.reduce((current, value) => Math.max(current, value), Number.NEGATIVE_INFINITY);
    return { column, count: values.length, sum, mean: sum / values.length, min: minimum, max: maximum };
  });
  const groupBy = input.groupBy && headers.includes(input.groupBy) ? input.groupBy : headers.find((header) => !numericColumns.includes(header)) ?? "All rows";
  const valueColumn = input.valueColumn && numericColumns.includes(input.valueColumn) ? input.valueColumn : numericColumns[0];
  const grouped = new Map<string, { count: number; value: number }>();
  for (const row of records) {
    const label = groupBy === "All rows" ? "All rows" : String(row[groupBy] || "(blank)");
    const current = grouped.get(label) ?? { count: 0, value: 0 };
    current.count++;
    current.value += numeric(String(row[valueColumn] ?? "")) ?? 0;
    grouped.set(label, current);
  }
  const groups = [...grouped.entries()].map(([label, values]) => ({ label, ...values })).sort((a, b) => b.value - a.value).slice(0, 20);
  return {
    fileName, rowCount: records.length, columns: headers, statistics, groups,
    chart: { title: `${valueColumn} by ${groupBy}`, labels: groups.map((group) => group.label), values: groups.map((group) => group.value) },
  };
}
