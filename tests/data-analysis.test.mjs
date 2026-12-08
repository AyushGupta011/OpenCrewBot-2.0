import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { test } from "node:test";
import { analyzeSpreadsheet, parseCsv } from "../src/lib/server/data-analysis.ts";

test("CSV analysis computes row statistics and group totals from the supplied cells", async () => {
  const csv = 'segment,orders,revenue\n"North, East",2,100\nSouth,3,240\nSouth,1,60\n';
  const result = await analyzeSpreadsheet({ fileName: "sample.csv", contentBase64: Buffer.from(csv).toString("base64"), groupBy: "segment", valueColumn: "revenue" });
  assert.equal(result.rowCount, 3);
  assert.equal(result.statistics.find((row) => row.column === "revenue").sum, 400);
  assert.deepEqual(result.groups, [{ label: "South", count: 2, value: 300 }, { label: "North, East", count: 1, value: 100 }]);
  assert.deepEqual(result.chart.values, [300, 100]);
});

test("XLSX analysis reads workbook cells and computes numeric summaries", async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Sales");
  worksheet.addRows([["region", "revenue"], ["West", 25], ["West", 75], ["East", 50]]);
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  const result = await analyzeSpreadsheet({ fileName: "sales.xlsx", contentBase64: bytes.toString("base64") });
  assert.equal(result.rowCount, 3);
  assert.equal(result.statistics.find((row) => row.column === "revenue").mean, 50);
  assert.deepEqual(result.groups, [{ label: "West", count: 2, value: 100 }, { label: "East", count: 1, value: 50 }]);
});

test("CSV parser rejects unclosed quoted fields and preserves embedded commas", () => {
  assert.deepEqual(parseCsv('a,b\n"x,y",z'), [["a", "b"], ["x,y", "z"]]);
  assert.throws(() => parseCsv('a,b\n"x,y'), /quoted cell/);
});
