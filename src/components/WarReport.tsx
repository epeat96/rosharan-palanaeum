import { usePageReady } from '../lib/use-page-ready';
import { useState, useCallback, useEffect, useRef } from "react";
import { apiFetch } from "../lib/api-client";
import { getSessionSnapshot, subscribeSession } from "../lib/client-session";
import type { PayoutChange, PayoutOrigin } from "../lib/payout-client";
import type { ReportData, PayoutPlan } from "./war/types";
import { WarReportSummary } from "./war/WarReportSummary";
import {
  MAX_WAR_CONTROLS_DAYS,
  warControlsUrl,
  parseWarControlsUTC,
  validateWarControlsRange,
  formatWarControlsUTC,
  warControlsPreset,
  type WarControlsSource,
  type WarControlsOutcome,
} from "../lib/war-controls-state";

import { RawEventsPanel } from "./war/RawEventsPanel";
import { ImportJobsPanel } from "./war/ImportJobsPanel";
import { RawDataDangerZone } from "./war/RawDataDangerZone";
import { ReportHistory, type SavedReportEntry } from "./war/ReportHistory";
import { navigateWarSection } from './war/report-navigation';
import { sourceFromReport } from "./war/report-source";

// Each recipient revision is monotonic; a delayed acknowledged response cannot undo a later confirmation/correction.
function mergeConfirmedPayout(
  incoming?: PayoutPlan,
  known?: PayoutPlan,
): PayoutPlan | undefined {
  if (!incoming) return known;
  if (!known) return incoming;
  const rows = new Map(known.distribution.map((row) => [row.memberId, row]));
  return {
    ...incoming,
    distribution: incoming.distribution.map((row) => {
      const prior = rows.get(row.memberId);
      return prior && (prior.paymentRevision ?? 0) > (row.paymentRevision ?? 0)
        ? prior
        : row;
    }),
  };
}

export default function WarReport() {
  const base = import.meta.env.BASE_URL;

  // Defaults and presets use UTC calendar days, including today.
  const initialRange = warControlsPreset(7);
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [startTime, setStartTime] = useState(initialRange.startTime);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [endTime, setEndTime] = useState(initialRange.endTime);

  const [sectionNavigation, setSectionNavigation] = useState({ id: "", sequence: 0 });
  const requestSectionNavigation = useCallback((id: string) => {
    setSectionNavigation(previous => ({ id, sequence: previous.sequence + 1 }));
  }, []);
  useEffect(() => {
    if (sectionNavigation.sequence) navigateWarSection(sectionNavigation.id);
  }, [sectionNavigation]);

  const [warId, setWarId] = useState("");
  const [warResult, setWarResult] = useState<WarControlsOutcome>("unknown");
  const [reportSource, setReportSource] = useState<WarControlsSource | null>(
    null,
  );
  const sourceSelectionKey = [warId, startDate, startTime, endDate, endTime].join("|");
  const sourceSelection = useRef({key: sourceSelectionKey});
  if (sourceSelection.current.key !== sourceSelectionKey) sourceSelection.current = {key: sourceSelectionKey};
  const renderedSource = sourceSelection.current;
  const usingWarId = Boolean(warId.trim());
  const rangeError = usingWarId
    ? /^[1-9]\d*$/.test(warId.trim()) &&
      Number.isSafeInteger(Number(warId.trim()))
      ? null
      : "War ID must be a positive whole number."
    : validateWarControlsRange(
        parseWarControlsUTC(startDate, startTime),
        parseWarControlsUTC(endDate, endTime),
        MAX_WAR_CONTROLS_DAYS,
      );

  const applyPreset = (days: number) => {
    const range = warControlsPreset(days);
    setWarId("");
    setStartDate(range.startDate);
    setStartTime(range.startTime);
    setEndDate(range.endDate);
    setEndTime(range.endTime);
  };

  const [statusMsg, setStatusMsg] = useState("");
  const [report, setReport] = useState<ReportData | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [viewMode, setViewMode] = useState<"summary" | "raw">("summary");
  const [currentReportName, setCurrentReportName] = useState<string | null>(
    null,
  );
  const [currentSaved, setCurrentSaved] = useState<SavedReportEntry | null>(
    null,
  );
  const [historicalRevision, setHistoricalRevision] = useState<number | null>(
    null,
  );
  const [saveNameInput, setSaveNameInput] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveConflict, setSaveConflict] = useState<SavedReportEntry | null>(
    null,
  );
  const [versionOrigin, setVersionOrigin] = useState<SavedReportEntry | null>(
    null,
  );
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [importBusy, setImportBusy] = useState(false);
  const saveLock = useRef(false);
  const reportRequest = useRef(0);
  const deepLinkLoaded = useRef(false);
  const [canManagePayouts, setCanManagePayouts] = useState(false);
  const management = useRef(false);
  const priorManagement = useRef(false);
  const [canManageReports, setCanManageReports] = useState(false);
  const [permissionsStatus, setPermissionsStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const permissionRequest = useRef(0);
  const [initialSourceSettled, setInitialSourceSettled] = useState(false);
  usePageReady('war-permissions', permissionsStatus !== 'loading');
  usePageReady('war-source', permissionsStatus === 'error' || initialSourceSettled);
  usePageReady('war-imports', permissionsStatus === 'error' || (permissionsStatus === 'ready' && !canManageReports));
  usePageReady('war-history', permissionsStatus === 'error');
  management.current = permissionsStatus === 'ready' && canManageReports;
  const [sessionIdentity, setSessionIdentity] = useState<string | null>(null);
  const sessionIdentityRef = useRef<string | null>(null);
  const knownAccount = useRef<string | null>(null);
  const reportOwner = useRef<string | null>(null);
  const identityGeneration = useRef(0);
  const mounted = useRef(true);
  const payoutCache = useRef(
    new Map<
      string,
      {
        reportName: string;
        payout?: PayoutPlan;
        requiresReload: boolean;
        revision: number;
        pendingOperation?: number;
      }
    >(),
  );
  const payoutOperation = useRef(0);
  const visibleIdentity = useRef<string | null>(null);
  const visibleSavedContext = useRef({
    id: currentSaved?.id,
    name: currentReportName,
    historical: Boolean(historicalRevision),
  });
  visibleSavedContext.current = {
    id: currentSaved?.id,
    name: currentReportName,
    historical: Boolean(historicalRevision),
  };
  const visiblePayoutMutable = useRef(false);
  visiblePayoutMutable.current =
    canManagePayouts &&
    permissionsStatus === "ready" &&
    !historicalRevision &&
    !currentSaved?.archived_at && report?.report?.trust !== 'legacy-unverified';
  const savedIdentity = (
    name: string,
    data: ReportData,
    owner = sessionIdentityRef.current,
  ): string | null => {
    const faction = data.meta?.ourFactionId;
    return owner &&
      Number.isSafeInteger(faction) &&
      faction > 0 &&
      Number(owner.split(":")[1]) === faction
      ? `${owner}:${encodeURIComponent(name)}`
      : null;
  };
  const reportIdentity =
    report &&
    currentReportName &&
    sessionIdentity &&
    reportOwner.current === sessionIdentity
      ? savedIdentity(currentReportName, report, reportOwner.current)
      : null;
  visibleIdentity.current = reportIdentity;
  if (
    reportIdentity &&
    !historicalRevision &&
    report &&
    currentReportName &&
    !payoutCache.current.has(reportIdentity)
  ) {
    payoutCache.current.set(reportIdentity, {
      reportName: currentReportName,
      payout: report.payout,
      requiresReload: false,
      revision: 0,
    });
  }
  // Parent ownership survives Summary unmounts. Set the barrier synchronously,
  // before HTTP dispatch, so even a stale/double-click handler cannot send twice.
  const onPayoutBegin = useCallback(
    (origin: PayoutOrigin): number | undefined => {
      const existing = payoutCache.current.get(origin.reportIdentity);
      if (
        !visiblePayoutMutable.current ||
        !mounted.current ||
        !sessionIdentityRef.current ||
        visibleIdentity.current !== origin.reportIdentity ||
        !existing ||
        existing.reportName !== origin.reportName ||
        existing.requiresReload ||
        existing.pendingOperation !== undefined
      )
        return;
      const operationId = ++payoutOperation.current;
      payoutCache.current.set(origin.reportIdentity, {
        ...existing,
        pendingOperation: operationId,
        revision: existing.revision + 1,
      });
      setReport((current) =>
        current && visibleIdentity.current === origin.reportIdentity
          ? { ...current }
          : current,
      );
      return operationId;
    },
    [],
  );
  const onPayoutChange = useCallback((change: PayoutChange) => {
    const existing = payoutCache.current.get(change.reportIdentity);
    if (!existing || existing.reportName !== change.reportName) return;
    // A delayed/duplicate completion owns only its original operation.
    if (
      change.operationId === undefined ||
      existing.pendingOperation !== change.operationId
    )
      return;
    const entry = {
      ...existing,
      payout: mergeConfirmedPayout(change.payout, existing.payout),
      pendingOperation: undefined,
      requiresReload: existing.requiresReload || change.requiresReload,
      revision: existing.revision + 1,
    };
    payoutCache.current.set(change.reportIdentity, entry);
    if (!mounted.current) return;
    setReport((current) =>
      current &&
      !visibleSavedContext.current.historical &&
      visibleIdentity.current === change.reportIdentity
        ? { ...current, ...(entry.payout ? { payout: entry.payout } : {}) }
        : current,
    );
  }, []);

  // Discard account-bound views, but keep exact-origin payout barriers and ACKs.
  const invalidateAccountState = useCallback(() => {
    reportRequest.current++;
    reportOwner.current = null;
    setSessionIdentity(null);
    visibleIdentity.current = null;
    setReport(null);
    setReportSource(null);
    setCurrentReportName(null);
    setCurrentSaved(null);
    setHistoricalRevision(null);
    setVersionOrigin(null);
    setSaveConflict(null);
    setSaveNameInput("");
    setStatusMsg("");
    setSessionEpoch((value) => value + 1);
    setImportBusy(false);
    setLoadingReport(false);
    setHistoryRefresh((value) => value + 1);
  }, []);
  const loadPermissions = useCallback(async () => {
    const attempt = ++permissionRequest.current;
    identityGeneration.current++;
    reportRequest.current++;
    visiblePayoutMutable.current = false;
    // Keep the display identity stable while capability verification is pending.
    // The verified ref and mutation gates are revoked synchronously below.
    sessionIdentityRef.current = null;
    management.current = false;
    setCanManageReports(false);
    setCanManagePayouts(false);
    setPermissionsStatus("loading");
    setLoadingReport(false);
    try {
      const response = await apiFetch("/api/users/me");
      const data = response.ok ? await response.json() : null;
      if (
        !Number.isSafeInteger(data?.id) || data.id <= 0 ||
        !Number.isSafeInteger(data?.factionId) || data.factionId <= 0
      )
        throw new Error("Permissions unavailable");
      if (!mounted.current || permissionRequest.current !== attempt) return;
      const identity = `${data.id}:${data.factionId}`;
      if ((knownAccount.current && knownAccount.current !== identity) ||
          (priorManagement.current && data.can_manage_reports !== true))
        invalidateAccountState();
      priorManagement.current = data.can_manage_reports === true;
      knownAccount.current = identity;
      sessionIdentityRef.current = identity;
      setSessionIdentity(identity);
      setCanManageReports(data.can_manage_reports === true);
      setCanManagePayouts(data.can_manage_payouts === true);
      // Reconcile only the original account's current report, never a historical snapshot.
      setReport((current) => {
        const context = visibleSavedContext.current;
        if (
          !current || reportOwner.current !== identity ||
          !context.name || context.historical
        ) return current;
        const key = savedIdentity(context.name, current, identity);
        const known = key ? payoutCache.current.get(key)?.payout : undefined;
        return known
          ? { ...current, payout: mergeConfirmedPayout(current.payout, known) }
          : current;
      });
      setPermissionsStatus("ready");
    } catch {
      if (!mounted.current || permissionRequest.current !== attempt) return;
      invalidateAccountState();
      setPermissionsStatus("error");
    }
  }, [invalidateAccountState]);
  useEffect(() => {
    mounted.current = true;
    void loadPermissions();
    const onSessionChange = (event: Event) => {
      visiblePayoutMutable.current = false;
      sessionIdentityRef.current = null;
      setCanManageReports(false);
      if ((event as CustomEvent<{ reason?: string }>).detail?.reason !== "permissions")
        invalidateAccountState();
      void loadPermissions();
    };
    // Focus/timer revalidation can publish an account switch without a DOM event.
    const unsubscribe = subscribeSession(() => {
      const snapshot = getSessionSnapshot();
      if (snapshot.status === "authenticated" && snapshot.user) {
        const identity = `${snapshot.user.id}:${snapshot.user.factionId}`;
        if (identity !== sessionIdentityRef.current) {
          visiblePayoutMutable.current = false;
          sessionIdentityRef.current = null;
          if ((knownAccount.current && knownAccount.current !== identity) ||
              (priorManagement.current && snapshot.user.can_manage_reports !== true))
            invalidateAccountState();
          void loadPermissions();
        } else {
          if (snapshot.user.can_manage_reports !== true) {
            visiblePayoutMutable.current = false;
            management.current = false;
            if (priorManagement.current) {
              identityGeneration.current++;
              invalidateAccountState();
            }
          }
          priorManagement.current = snapshot.user.can_manage_reports === true;
          setCanManageReports(snapshot.user.can_manage_reports === true);
          setCanManagePayouts(snapshot.user.can_manage_payouts === true);
        }
      } else {
        permissionRequest.current++;
        identityGeneration.current++;
        reportRequest.current++;
        visiblePayoutMutable.current = false;
        sessionIdentityRef.current = null;
        setSessionIdentity(null);
        setCanManageReports(false);
        setLoadingReport(false);
        setPermissionsStatus("error");
        setCanManagePayouts(false);
        management.current = false;
        invalidateAccountState();
      }
    });
    // Reverify missed cross-tab changes before restoring actions on return.
    const onFocus = () => { void loadPermissions(); };
    window.addEventListener?.("rosharan_session_changed", onSessionChange);
    window.addEventListener?.("focus", onFocus);
    return () => {
      mounted.current = false;
      identityGeneration.current++;
      reportRequest.current++;
      permissionRequest.current++;
      window.removeEventListener?.("rosharan_session_changed", onSessionChange);
      window.removeEventListener?.("focus", onFocus);
      unsubscribe();
    };
  }, [loadPermissions, invalidateAccountState]);

  // Resolve and validate the source before any import/report request.
  const resolveTimes = useCallback(async (): Promise<WarControlsSource> => {
    if (!management.current || sourceSelection.current !== renderedSource) throw new Error("Choose the war again before loading data.");
    if (rangeError) throw new Error(rangeError);
    const owner = sessionIdentityRef.current;
    const generation = identityGeneration.current;
    const current = () => mounted.current && owner &&
      sessionIdentityRef.current === owner && identityGeneration.current === generation && sourceSelection.current === renderedSource;
    if (!current()) throw new Error("Verify your session before loading a source.");
    if (warId.trim()) {
      setStatusMsg(`Finding war dates…`);
      const res = await apiFetch(
        `/api/war/get-war-times?warId=${encodeURIComponent(warId.trim())}`,
      );
      const data = await res.json();
      if (!current()) throw new Error("The source session changed. Load the source again.");
      if (!res.ok) throw new Error(data.error || "Failed to fetch war details");
      const { start, end, warResult: fetchedResult } = data;
      const error = validateWarControlsRange(start, end, MAX_WAR_CONTROLS_DAYS);
      if (error) throw new Error(`War ID returned an invalid range: ${error}`);
      const startISO = new Date(start * 1000).toISOString();
      const endISO = new Date(end * 1000).toISOString();
      setStartDate(startISO.slice(0, 10));
      setStartTime(startISO.slice(11, 19));
      setEndDate(endISO.slice(0, 10));
      setEndTime(endISO.slice(11, 19));
      return {
        version: 1,
        from: start,
        to: end,
        warId: warId.trim(),
        warResult:
          fetchedResult === "victory" || fetchedResult === "defeat"
            ? fetchedResult
            : "unknown",
      };
    }
    return {
      version: 1,
      from: parseWarControlsUTC(startDate, startTime)!,
      to: parseWarControlsUTC(endDate, endTime)!,
      warId: null,
      warResult: "unknown",
    };
  }, [warId, startDate, startTime, endDate, endTime, rangeError, renderedSource]);

  const loadReport = useCallback(
    async (versionFrom?: {
      entry: SavedReportEntry;
      source: WarControlsSource;
    }) => {
      if (!management.current || versionFrom?.entry.trust === "legacy-unverified" || saveLock.current || !sessionIdentityRef.current || !mounted.current) return;
      const owner = sessionIdentityRef.current;
      const generation = identityGeneration.current;
      const attempt = ++reportRequest.current;
      const current = () => mounted.current && reportRequest.current === attempt &&
        sessionIdentityRef.current === owner && identityGeneration.current === generation;
      setLoadingReport(true);
      try {
        const source = versionFrom?.source ?? (await resolveTimes());
        if (!current()) return;
        const params = new URLSearchParams({
          from: String(source.from),
          to: String(source.to),
        });
        if (source.warId) params.set("warId", source.warId);
        const response = await apiFetch(`/api/war/report?${params}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Report unavailable");
        if (!current()) return;
        const loadedSource = sourceFromReport(data) ?? source;
        if (Number(owner.split(":")[1]) !== data.meta?.ourFactionId)
          throw new Error("Report identity changed. Reload under the current faction.");
        reportOwner.current = owner;
        setReport(data);
        setReportSource(loadedSource);
        setWarResult(loadedSource.warResult);
        setCurrentReportName(null);
        setCurrentSaved(null);
        setHistoricalRevision(null);
        setSaveConflict(null);
        setVersionOrigin(versionFrom?.entry ?? null);
        setSaveNameInput(
          versionFrom
            ? `${versionFrom.entry.name} v${versionFrom.entry.revision + 1}`
            : `${data.meta?.opposingFactionName || "Unknown Faction"} ${new Date(loadedSource.from * 1000).toISOString().slice(0, 10)} to ${new Date(loadedSource.to * 1000).toISOString().slice(0, 10)}`,
        );
        setStatusMsg("Report ready.");
        requestSectionNavigation("war-report-overview");
      } catch (err) {
        if (current())
          setStatusMsg(
            "Could not open the report. Try again.",
          );
      } finally {
        if (current()) setLoadingReport(false);
      }
    },
    [resolveTimes, requestSectionNavigation],
  );

  const loadSavedReport = useCallback(
    async (entry: Pick<SavedReportEntry, "id">, revision?: number, navigate = true) => {
      if (saveLock.current || !sessionIdentityRef.current || !mounted.current) return;
      const owner = sessionIdentityRef.current;
      const generation = identityGeneration.current;
      const attempt = ++reportRequest.current;
      const current = () => mounted.current && reportRequest.current === attempt &&
        sessionIdentityRef.current === owner && identityGeneration.current === generation;
      const revisions = new Map(
        [...payoutCache.current].map(([key, value]) => [key, value.revision]),
      );
      setLoadingReport(true);
      setStatusMsg("Loading saved report…");
      try {
        const response = await apiFetch(
          `/api/war/reports/id/${encodeURIComponent(entry.id)}${revision ? `?revision=${revision}` : ""}`,
        );
        const data: ReportData = await response.json();
        if (!response.ok || !data.report)
          throw new Error(
            "Saved report unavailable. Reload history and try again.",
          );
        if (!current()) return;
        const name = data.report.name;
        const source = sourceFromReport(data);
        const identity = savedIdentity(name, data, owner);
        if (!identity) throw new Error("Report identity changed. Reload under the current faction.");
        reportOwner.current = owner;
        const cached = identity ? payoutCache.current.get(identity) : undefined;
        // Historical snapshots never reconcile a current payout uncertainty or pending operation.
        const payout = revision
          ? data.payout
          : mergeConfirmedPayout(data.payout, cached?.payout);
        if (identity && !revision)
          payoutCache.current.set(identity, {
            ...cached,
            reportName: name,
            payout,
            requiresReload: Boolean(
              cached?.requiresReload &&
                cached.revision > (revisions.get(identity) ?? 0),
            ),
            revision: (cached?.revision ?? 0) + 1,
          });
        setReport({ ...data, ...(payout ? { payout } : {}) });
        setReportSource(source);
        setWarResult(source?.warResult ?? "unknown");
        if (source) {
          const startISO = new Date(source.from * 1000).toISOString();
          const endISO = new Date(source.to * 1000).toISOString();
          setStartDate(startISO.slice(0, 10));
          setStartTime(startISO.slice(11, 19));
          setEndDate(endISO.slice(0, 10));
          setEndTime(endISO.slice(11, 19));
          setWarId(source.warId ?? "");
        }
        setCurrentReportName(name);
        setCurrentSaved({ ...data.report, war_result: data.warResult });
        setHistoricalRevision(revision ?? null);
        setVersionOrigin(null);
        setSaveNameInput("");
        setSaveConflict(null);
        setStatusMsg(
          `Report ready: ${name}${revision ? " · earlier copy" : ""}`,
        );
        if (navigate) requestSectionNavigation("war-report-overview");
      } catch (err) {
        if (current())
          setStatusMsg(
            "Could not open this saved report. Try again.",
          );
      } finally {
        if (current()) setLoadingReport(false);
      }
    },
    [requestSectionNavigation],
  );

  useEffect(() => {
    if (permissionsStatus !== "ready" || deepLinkLoaded.current) return;
    deepLinkLoaded.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("reportId");
    const revision = params.get("revision");
    if (id && id.length <= 200)
      void loadSavedReport(
        { id },
        revision &&
          /^[1-9]\d*$/.test(revision) &&
          Number.isSafeInteger(Number(revision))
          ? Number(revision)
          : undefined,
        false,
      ).finally(() => { if (mounted.current) setInitialSourceSettled(true); });
    else setInitialSourceSettled(true);
  }, [permissionsStatus, loadSavedReport]);

  const saveReport = useCallback(
    async (operation: "create" | "replace" | "version" = "create") => {
      if (
        !management.current ||
        report?.report?.trust === "legacy-unverified" ||
        versionOrigin?.trust === "legacy-unverified" ||
        saveConflict?.trust === "legacy-unverified" ||
        !mounted.current ||
        !sessionIdentityRef.current ||
        reportOwner.current !== sessionIdentityRef.current ||
        !report?.snapshotToken ||
        !saveNameInput.trim() ||
        saveLock.current
      )
        return;
      const origin =
        operation === "replace"
          ? saveConflict
          : operation === "version"
            ? (currentSaved ?? versionOrigin)
            : null;
      if (operation !== "create" && (!origin || origin.trust !== "server-generated")) return;
      if (
        origin &&
        [...payoutCache.current.values()].some(
          (value) =>
            value.reportName === origin.name &&
            (value.requiresReload || value.pendingOperation !== undefined),
        )
      ) {
        setStatusMsg(
          "Reload this report to check its payouts before changing it.",
        );
        return;
      }
      const owner = sessionIdentityRef.current;
      const generation = identityGeneration.current;
      const current = () => mounted.current && sessionIdentityRef.current === owner &&
        identityGeneration.current === generation;
      saveLock.current = true;
      setIsSaving(true);
      try {
        const response = await apiFetch("/api/war/reports", {
          method: "POST",
          body: JSON.stringify({
            name: saveNameInput.trim(),
            snapshotToken: report.snapshotToken,
            operation,
            warResult,
            ...(origin
              ? { id: origin.id, expectedRevision: origin.revision }
              : {}),
          }),
        });
        const data = await response.json();
        if (!current()) return;
        if (!response.ok) {
          if (response.status === 409) {
            let existing = data.existing;
            // Conflict metadata may omit trust, or middleware may redact it. Resolve the exact name,
            // never scan an unbounded substring result or silently retry the write.
            if (!existing || !["server-generated", "legacy-unverified"].includes(existing.trust)) {
              const lookup = await apiFetch(
                `/api/war/reports/${encodeURIComponent(saveNameInput.trim())}`,
              );
              const stored = lookup.ok ? await lookup.json() : null;
              if (!current()) return;
              existing = stored?.report ?? existing;
            }
            setSaveConflict(
              existing &&
                typeof existing.id === "string" &&
                existing.name === saveNameInput.trim() &&
                Number.isSafeInteger(existing.revision) &&
                existing.revision > 0
                ? existing
                : null,
            );
            setStatusMsg(
              "This report name is already in use. Open it, replace it, or choose another name.",
            );
            setHistoryRefresh((value) => value + 1);
            return;
          }
          throw new Error(
            data.error ||
              "Save outcome unavailable. Reload history to reconcile before retrying.",
          );
        }
        if (!data.id || !Number.isSafeInteger(data.revision))
          throw new Error(
            "Save outcome is unconfirmed. Reload history before retrying.",
          );
        setSaveConflict(null);
        setHistoryRefresh((value) => value + 1);
        // Reload server-acknowledged state; do not turn client payout state into accepted history.
        saveLock.current = false;
        await loadSavedReport({ id: data.id }, undefined, false);
      } catch (err) {
        if (!current()) return;
        setStatusMsg(
          "We could not check whether your report was saved. Check Saved reports before trying again.",
        );
        setHistoryRefresh((value) => value + 1);
      } finally {
        saveLock.current = false;
        if (mounted.current) setIsSaving(false);
      }
    },
    [
      canManageReports,
      report,
      saveNameInput,
      warResult,
      saveConflict,
      currentSaved,
      versionOrigin,
      loadSavedReport,
    ],
  );

  const isIdentityCurrent = useCallback((identity: string) =>
    mounted.current && sessionIdentityRef.current === identity, []);
  const resolveImportSource = useCallback(async () => {
    const owner = sessionIdentityRef.current;
    const generation = identityGeneration.current;
    const source = await resolveTimes();
    if (!mounted.current || owner !== sessionIdentityRef.current || generation !== identityGeneration.current)
      throw new Error("The import session changed. Resolve the source again.");
    if (
      reportSource && (reportSource.from !== source.from || reportSource.to !== source.to ||
        reportSource.warId !== source.warId || reportSource.warResult !== source.warResult)
    )
      setStatusMsg("The selected war has changed. Choose View report to see its results.");
    return source;
  }, [resolveTimes, reportSource]);
  const isRunning = importBusy;
  const refreshingPermissions = permissionsStatus === "loading" && sessionIdentity !== null;
  // Keep the last verified layout while checking access. Permission refs and
  // handlers remain revoked; replacing the page would clamp the scroll offset.
  const showManagement = canManageReports || (refreshingPermissions && priorManagement.current);
  const showVerifiedLayout = permissionsStatus === "ready" || refreshingPermissions;
  const controlsLocked = isRunning || loadingReport || isSaving || permissionsStatus !== "ready";
  const payoutEntry = reportIdentity
    ? payoutCache.current.get(reportIdentity)
    : undefined;
  const payoutLocked =
    Boolean(currentReportName && !reportIdentity) ||
    Boolean(historicalRevision) ||
    Boolean(currentSaved?.archived_at) ||
    report?.report?.trust === "legacy-unverified" ||
    Boolean(payoutEntry?.requiresReload);
  const scopeKey = [warId, startDate, startTime, endDate, endTime].join("|");
  const archiveGeneration = identityGeneration.current;
  const isArchiveOriginCurrent = useCallback(() =>
    mounted.current && Boolean(sessionIdentity) && sessionIdentityRef.current === sessionIdentity &&
    identityGeneration.current === archiveGeneration, [sessionIdentity, archiveGeneration]);
  const isRawOriginCurrent = useCallback(() =>
    management.current && isArchiveOriginCurrent(), [isArchiveOriginCurrent]);
  const onArchived = useCallback(
    (id: string, outcome: 'archived' | 'unknown' = 'archived') => {
      if (!isArchiveOriginCurrent() || visibleSavedContext.current.id !== id || visibleSavedContext.current.historical) return;
      const identity = visibleIdentity.current;
      const cached = identity ? payoutCache.current.get(identity) : undefined;
      if (identity && cached) payoutCache.current.set(identity, {
        ...cached, requiresReload: true, revision: cached.revision + 1,
      });
      // Compare the live updater's ID as well: an old A closure cannot archive B.
      setCurrentSaved((current) =>
        isArchiveOriginCurrent() && current?.id === id &&
        visibleSavedContext.current.id === id && !visibleSavedContext.current.historical && outcome === 'archived'
          ? { ...current, archived_at: Date.now() } : current,
      );
      setReport((current) => isArchiveOriginCurrent() && current && visibleSavedContext.current.id === id &&
        !visibleSavedContext.current.historical ? { ...current } : current);
    },
    [isArchiveOriginCurrent],
  );

  const accoladesHref = currentSaved
    ? warControlsUrl(base, `war/accolades?reportId=${encodeURIComponent(currentSaved.id)}&revision=${historicalRevision ?? currentSaved.revision}`)
    : report?.snapshotId
      ? warControlsUrl(base, `war/accolades?snapshotId=${encodeURIComponent(report.snapshotId)}`)
      : null;

  return (
    <div className="war-report space-y-6 min-w-0" aria-busy={permissionsStatus === "loading" || undefined}>
      {permissionsStatus === "loading" && (
        <p role="status" className={refreshingPermissions ? "sr-only" : undefined}>Checking access…</p>
      )}
      {permissionsStatus === "error" && (
        <div role="alert" className="theme-status alert alert-warning">
          <span>
            Could not check your access. Try again, then open your report.
          </span>
          <button
            className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
            onClick={() => loadPermissions()}
          >
            Try again
          </button>
        </div>
      )}

      {showVerifiedLayout && <details id="war-report-history" tabIndex={-1}
        className="war-disclosure theme-panel war-section-target" open={!showManagement}>
        <summary><span className="war-disclosure-title">Saved reports</span><span className="war-disclosure-hint">Past wars and awards</span></summary>
        <div className="war-disclosure-body"><ReportHistory
        key={`history:${sessionEpoch}`}
        canManage={showManagement}
        disabled={controlsLocked}
        onLoad={loadSavedReport}
        refreshKey={historyRefresh}
        onArchived={onArchived}
        isOriginCurrent={isArchiveOriginCurrent}
      /></div></details>}

      {showManagement && showVerifiedLayout && <>
      <section className="theme-panel theme-panel-body space-y-4 min-w-0" aria-labelledby="war-controls-heading">
        <div className="space-y-2">
          <h2 id="war-controls-heading" className="theme-section-title">1. Choose a war</h2>
          <p id="war-controls-range-help" className="text-sm theme-muted">
            Enter a War ID, or choose dates below.
          </p>
        </div>
        <div className="theme-field war-id-field">
          <label htmlFor="war-controls-war-id">War ID</label>
          <input id="war-controls-war-id" type="text" inputMode="numeric" placeholder="e.g. 46631"
            value={warId} onChange={(e) => setWarId(e.target.value)} disabled={controlsLocked}
            aria-describedby="war-controls-range-help war-active-source war-controls-range-error"
            aria-invalid={usingWarId && Boolean(rangeError)} className="input input-bordered min-h-11 w-full" />
        </div>
        <p id="war-active-source" className="text-sm war-source-summary">
          {usingWarId ? `War ${warId.trim()} selected.`
            : `Dates: ${startDate} to ${endDate} (TCT)`}
        </p>
        <details id="war-source-advanced" className="war-disclosure war-disclosure-inset">
          <summary><span className="war-disclosure-title">Choose dates instead</span></summary>
          <div className="war-disclosure-body space-y-4">
            <p className="text-sm theme-muted">Choose up to {MAX_WAR_CONTROLS_DAYS} days. Clear the War ID to use these dates.</p>
            <div className="theme-actions flex flex-wrap gap-3" role="group" aria-label="Date shortcuts (TCT)">
              {[1, 7, 31].map((days) => <button key={days} className="btn btn-ghost min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                disabled={controlsLocked} onClick={() => applyPreset(days)}>{days === 1 ? "Today (TCT)" : `Last ${days} days (TCT)`}</button>)}
            </div>
            <fieldset disabled={usingWarId || controlsLocked} aria-describedby="war-controls-range-help war-controls-range-error"
              className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 min-w-0">
              <legend className="sr-only">Choose dates (TCT)</legend>
              {[
                { id: "start-date", label: "Start Date (TCT)", type: "date", value: startDate, set: setStartDate },
                { id: "start-time", label: "Start Time (TCT)", type: "time", value: startTime, set: setStartTime },
                { id: "end-date", label: "End Date (TCT)", type: "date", value: endDate, set: setEndDate },
                { id: "end-time", label: "End Time (TCT)", type: "time", value: endTime, set: setEndTime },
              ].map((field) => <div key={field.id} className="theme-field">
                <label htmlFor={`war-controls-${field.id}`} className="text-sm">{field.label}</label>
                <input id={`war-controls-${field.id}`} type={field.type} step={field.type === "time" ? "1" : undefined}
                  required value={field.value} onChange={(e) => field.set(e.target.value)} aria-invalid={!usingWarId && Boolean(rangeError)}
                  className="input input-bordered min-h-11 w-full min-w-0 max-w-full" />
              </div>)}
            </fieldset>
          </div>
        </details>
        <p id="war-controls-range-error" className="text-sm text-error" aria-live="polite">{rangeError}</p>
      </section>

      <ImportJobsPanel
        key={`imports:${sessionEpoch}`}
        resolveSource={resolveImportSource}
        identityKey={sessionIdentity}
        isIdentityCurrent={isIdentityCurrent}
        verificationKey={permissionsStatus === "ready" ? identityGeneration.current : null}
        disabled={loadingReport || isSaving || Boolean(rangeError) || permissionsStatus !== "ready"}
        onBusyChange={setImportBusy}
      />
      <section
        className="theme-panel theme-panel-body space-y-4 min-w-0"
        aria-label="Load report"
      >
        <h2 id="war-review-heading" className="theme-section-title">
          3. View the report
        </h2>
        {importBusy && <p role="status">Data is still loading. This report may be missing some hits or revives.</p>}
        <button
          className="btn btn-primary min-h-11 h-auto whitespace-normal max-w-full min-w-0"
          disabled={loadingReport || isSaving || Boolean(rangeError) || permissionsStatus !== "ready"}
          onClick={() => loadReport()}
        >
          {loadingReport ? "Opening report…" : "View report"}
        </button>
      </section>

      </>}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={statusMsg ? "theme-status break-words" : "break-words"}
      >
        {statusMsg}
      </div>
      {!canManageReports && permissionsStatus === "ready" && <p>Open a saved report to see the results.</p>}
      {/* Retain the same owner's Summary/Panel hooks during a focus check.
          Capability props stay false until verification succeeds; failure,
          identity changes and rank loss discard the owner and loaded subtree. */}
      {permissionsStatus !== "error" && report && sessionIdentity &&
        reportOwner.current === sessionIdentity && (priorManagement.current || currentSaved) && (
        <section className="space-y-4 min-w-0" aria-label="Loaded report">
          <nav className="war-report-nav theme-panel" aria-label="Report sections">
            {accoladesHref && <a className="btn btn-primary war-accolades-action min-h-11 h-auto whitespace-normal" href={accoladesHref}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M8 3h8v7a4 4 0 0 1-8 0V3ZM8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4M12 14v5m-4 2h8m-6-2h4" />
              </svg>
              Accolades
            </a>}
            <div className="war-section-links">
              {[["overview", "Overview"], ["members", "Members"], ["payouts", "Payouts"], ["revives", "Revives"]].map(([id, label]) =>
                <a key={id} href={`#war-report-${id}`} onClick={(event) => { event.preventDefault(); requestSectionNavigation(`war-report-${id}`); }}
                  className="war-section-link">{label}</a>)}
            </div>
          </nav>
          <div id="war-report-overview" tabIndex={-1} className="theme-panel theme-panel-body space-y-4 min-w-0 war-section-target" aria-label="Report overview">
            <h3 className="theme-section-title break-words">
              {currentReportName
                ? `Report: ${currentReportName}`
                : "Current report"}
              {historicalRevision
                ? ` · earlier copy`
                : ""}
            </h3>
            <p className="text-sm" aria-live="polite">
              {reportSource
                ? `${formatWarControlsUTC(reportSource.from)} – ${formatWarControlsUTC(reportSource.to)} · ${warResult}`
                : "Dates were not saved with this report."}
            </p>
            {report.report?.trust === "legacy-unverified" && <p>Old report. You can only view it.</p>}
            <details id="war-report-advanced" className="war-disclosure war-disclosure-inset">
              <summary><span className="war-disclosure-title">More report options</span></summary>
              <div className="war-disclosure-body space-y-4">
                {showManagement && <>
                  <div className="theme-actions flex flex-wrap gap-3" role="group" aria-label="Report view">
                    <button className="btn min-h-11 h-auto whitespace-normal" disabled={controlsLocked} aria-pressed={viewMode === "summary"} onClick={() => setViewMode("summary")}>Summary</button>
                    <button className="btn min-h-11 h-auto whitespace-normal" disabled={controlsLocked} aria-pressed={viewMode === "raw"} onClick={() => setViewMode("raw")}>Attack and revive details</button>
                  </div>
                  {viewMode === "raw" && <RawEventsPanel key={reportSource ? `${reportSource.from}:${reportSource.to}` : "unknown"} source={reportSource} />}
                </>}
            {showManagement && report.report?.trust !== "legacy-unverified" &&
              currentSaved &&
              reportSource &&
              !historicalRevision && (
                <div className="space-y-2">
                  <p>
                    Make an updated copy. The saved report and past payments will stay in history.
                  </p>
                  <button
                    className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                    disabled={
                      controlsLocked ||
                      Boolean(payoutEntry?.pendingOperation) ||
                      Boolean(payoutEntry?.requiresReload)
                    }
                    onClick={() =>
                      loadReport({ entry: currentSaved, source: reportSource })
                    }
                  >
                    Update report
                  </button>
                </div>
              )}
              </div>
            </details>
            {showManagement && report.report?.trust !== "legacy-unverified" &&
              report.snapshotToken &&
              !historicalRevision && (
                <div className="space-y-2">
                  <label className="theme-field">
                    {versionOrigin ? "New copy name" : "Report name"}
                    <input
                      type="text"
                      placeholder="Report Name..."
                      maxLength={200}
                      className="input input-bordered min-h-11 w-full"
                      value={saveNameInput}
                      onChange={(e) => {
                        setSaveNameInput(e.target.value);
                        setSaveConflict(null);
                      }}
                      disabled={controlsLocked}
                    />
                  </label>
                  <button
                    className="btn btn-primary min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                    onClick={() =>
                      saveReport(versionOrigin ? "version" : "create")
                    }
                    disabled={
                      controlsLocked ||
                      isRunning ||
                      loadingReport ||
                      !saveNameInput.trim()
                    }
                  >
                    {isSaving
                      ? "Saving…"
                      : versionOrigin
                        ? "Save new copy"
                        : "Save report"}
                  </button>
                  {saveConflict && (
                    <div
                      role="alert"
                      className="border border-warning p-3 space-y-2"
                    >
                      <p>
                        A report named “{saveConflict.name}” already exists. Open it, replace it, or choose a new name. Past payments will be kept.
                        {saveConflict.trust !== "server-generated" && " This report can only be viewed."}
                      </p>
                      <div className="theme-actions flex flex-wrap gap-3">
                        <button
                          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                          disabled={controlsLocked}
                          onClick={() => loadSavedReport(saveConflict)}
                        >
                          Open saved report
                        </button>
                        {saveConflict.trust === "server-generated" && <button
                          className="btn btn-warning min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                          disabled={controlsLocked}
                          onClick={() => saveReport("replace")}
                        >
                          Replace report
                        </button>}
                        {saveConflict.trust === "server-generated" && <button
                          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                          disabled={controlsLocked}
                          onClick={() => {
                            setVersionOrigin(saveConflict);
                            setSaveNameInput(
                              `${saveConflict.name} v${saveConflict.revision + 1}`,
                            );
                            setSaveConflict(null);
                          }}
                        >
                          Make a new copy
                        </button>}
                        <button
                          className="btn min-h-11 h-auto whitespace-normal max-w-full min-w-0"
                          disabled={controlsLocked}
                          onClick={() => setSaveConflict(null)}
                        >
                          Keep saved report
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
          </div>
          <p className="sr-only" role="status">
            {viewMode === "raw"
              ? "Attack and revive details view selected"
              : "Summary view selected"}
          </p>
            <WarReportSummary
              key={reportIdentity ?? "live"}
              report={report}
              canManagePayouts={canManagePayouts}
              permissionsPending={refreshingPermissions}
              reportName={currentReportName}
              savedReport={currentSaved ? { reportId: currentSaved.id, expectedReportRevision: currentSaved.revision } : undefined}
              reportIdentity={reportIdentity ?? undefined}
              payoutRequiresReload={payoutLocked}
              payoutPending={payoutEntry?.pendingOperation !== undefined}
              onPayoutBegin={onPayoutBegin}
              onPayoutChange={onPayoutChange}
            />
        </section>
      )}
      {canManageReports && !report && !loadingReport && (
        <p role="status">
          Select a range, import data if needed, then load a report or open
          saved history.
        </p>
      )}
      {showManagement && (
        <details id="war-data-tools" className="war-disclosure theme-panel">
          <summary><span className="war-disclosure-title">Remove war data</span></summary>
          <div className="war-disclosure-body"><RawDataDangerZone
          resolveSource={resolveTimes}
          isOriginCurrent={isRawOriginCurrent}
          scopeKey={scopeKey}
          disabled={controlsLocked || Boolean(rangeError)}
          onDeleted={() => {
            setStatusMsg(
              "War data removed. Saved reports were kept.",
            );
          }}
        /></div></details>
      )}
    </div>
  );
}
