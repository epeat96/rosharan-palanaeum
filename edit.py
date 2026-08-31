import re

with open('src/components/WarReport.tsx', 'r') as f:
    content = f.read()

# 1. Replace imports and remove types
imports_types_old = """import { useState, useCallback, useEffect } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid,
} from 'recharts';
import { apiFetch } from '../lib/api-client';

// ── Types ────────────────────────────────────────────────────────────────────

interface MemberAttack {
  attackerId: number;
  member: string;
  total: number;
  totalValid: number;
  totalInvalid: number;
  inside: number;
  validOutside: number;
  invalidOutside: number;
}

interface MemberRevive {
  reviverId: number;
  member: string;
  total: number;
  successful: number;
  failed: number;
  avgChancePct: number;
}

interface ReportData {
  meta?: {
    opposingFactionName: string;
  };
  attacks: {
    total: number;
    totalValid: number;
    totalInvalid: number;
    inside: number;
    validOutside: number;
    invalidOutside: number;
    uniqueAttackers: number;
    members: MemberAttack[];
    raw?: any[];
  };
  revives: {
    total: number;
    successful: number;
    failed: number;
    uniqueRevivers: number;
    members: MemberRevive[];
    raw?: any[];
  };
}"""

imports_types_new = """import { useState, useCallback, useEffect } from 'react';
import { apiFetch } from '../lib/api-client';
import type { ReportData } from './war/types';
import { WarReportSummary } from './war/WarReportSummary';"""

content = content.replace(imports_types_old, imports_types_new)

# 2. Remove StatCard
stat_card_regex = re.compile(r"// ── Stat Card ────────────────────────────────────────────────────────────────\n\nfunction StatCard\(.*?\).*?\}\n\n", re.DOTALL)
content = stat_card_regex.sub("", content)

# 3. Remove ChartTooltip
chart_tooltip_regex = re.compile(r"// ── Custom Tooltip ───────────────────────────────────────────────────────────\n\nfunction ChartTooltip\(.*?\).*?\}\n\n", re.DOTALL)
content = chart_tooltip_regex.sub("", content)

# 4. Remove exportToCsv and columns
export_cols_regex = re.compile(r"  const exportToCsv =.*?  \];\n", re.DOTALL)
content = export_cols_regex.sub("", content)

# 5. Replace summary section
summary_regex = re.compile(r"          \) : \(\n            <>\n          \{\/\* ═══════════ ATTACKS SECTION ═══════════ \*\/.*?            <\/>\n          \)\}", re.DOTALL)
content = summary_regex.sub(r"          ) : (\n            <WarReportSummary report={report as ReportData} reportName={currentReportName} />\n          )}", content)


with open('src/components/WarReport.tsx', 'w') as f:
    f.write(content)
print("Done")
