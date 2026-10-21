// Immutable baseline DataTable from 13519c7, retained only for measured regression comparison.
import React, { useState } from "react";
function DataTable({
  columns,
  rows,
}: {
  columns: { key: string; label: string }[];
  rows: Record<string, unknown>[];
}) {
  return (
    <>
      {/* Desktop: daisyUI table */}
      <div className="overflow-x-auto hidden md:block">
        <table className="table table-sm table-zebra">
          <thead>
            <tr className="text-primary font-cinzel">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={
                    col.key === "member" ||
                    col.key === "attacker_name" ||
                    col.key === "reviver_name"
                      ? "text-left"
                      : "text-right"
                  }
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="hover border-base-content/10">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={
                      col.key === "member" ||
                      col.key === "attacker_name" ||
                      col.key === "reviver_name"
                        ? "text-left"
                        : "text-right"
                    }
                  >
                    {String(row[col.key] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: stacked cards */}
      <div className="flex flex-col gap-3 md:hidden">
        {rows.map((row, i) => (
          <div
            key={i}
            className="card bg-base-300 border border-base-content/10 p-3"
          >
            {columns.map((col) => (
              <div
                key={col.key}
                className="flex justify-between text-sm py-0.5"
              >
                <span className="text-primary/70 font-cinzel text-xs uppercase tracking-wider">
                  {col.label}
                </span>
                <span className="text-right">{String(row[col.key] ?? "")}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

const raw = Array.from({ length: 10000 }, (_, id) => ({
  id: id + 1,
  started: 1772328600,
  attacker_name: `Member ${id + 1}`,
  result: "Hospitalized",
  chain: 1,
  respect_gain: 1.5,
}));
const columns = [
  { key: "started", label: "Time (UTC)" },
  { key: "attacker_name", label: "Attacker" },
  { key: "result", label: "Result" },
  { key: "chain", label: "Chain" },
  { key: "respect_gain", label: "Respect" },
];
export default function LegacyRaw() {
  const [search, setSearch] = useState("");
  return (
    <section aria-label="Legacy raw fixture">
      <label>
        Legacy raw search
        <input
          aria-label="Legacy raw search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <DataTable
        columns={columns}
        rows={raw.filter((a) =>
          JSON.stringify(a).toLowerCase().includes(search.toLowerCase()),
        )}
      />
    </section>
  );
}
