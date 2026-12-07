/**
 * Spreadsheet formula-injection neutralisation (OWASP CSV injection guidance).
 * Cells that a spreadsheet would evaluate as a formula get a leading apostrophe.
 * Plain numbers such as -12.5 or +44 are left alone.
 */

const DANGEROUS_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?(\d+([.,]\d+)*|\d*[.,]\d+)([eE][+-]?\d+)?$/;

export function neutralizeCell(value: string): { value: string; changed: boolean } {
  if (!DANGEROUS_START.test(value) || PLAIN_NUMBER.test(value.trim())) return { value, changed: false };
  return { value: `'${value}`, changed: true };
}

export function neutralizeRows(rows: string[][]): { rows: string[][]; changedCells: number } {
  let changedCells = 0;
  const out = rows.map((row) =>
    row.map((cell) => {
      const r = neutralizeCell(cell);
      if (r.changed) changedCells++;
      return r.value;
    }),
  );
  return { rows: out, changedCells };
}
