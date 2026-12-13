import nodemailer from "nodemailer";

export interface SyncAlertDriftRow {
  changeType: string;
  hostname: string;
  externalId: string;
  changes: string;
}

export interface SyncAlertPayload {
  runId: string;
  platform: string;
  status: "SUCCESS" | "FAILED";
  discovered: number;
  created: number;
  updated: number;
  unchanged: number;
  orphaned: number;
  driftRows?: SyncAlertDriftRow[];
  driftDetails?: string[];
  errorMessage?: string;
}

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "localhost",
  port: Number(process.env.SMTP_PORT || 1025),
  secure: false,
});

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendSyncAlert(payload: SyncAlertPayload): Promise<void> {
  const enabled = (process.env.ALERTS_ENABLED ?? "true").toLowerCase() === "true";
  if (!enabled) return;

const hasChangesOrOrphans =
    payload.created > 0 || payload.updated > 0 || payload.orphaned > 0;
  const isFailure = payload.status === "FAILED";
  const alertOnNoChange =
    (process.env.ALERT_ON_NO_CHANGE ?? "false").toLowerCase() === "true";

  if (!isFailure && !hasChangesOrOrphans && !alertOnNoChange) {
    return;
  }

  const severity = isFailure
    ? "CRITICAL"
    : payload.orphaned > 0 || payload.updated > 0
      ? "DRIFT"
      : "INFO";

  const subject = `[${severity}] VM Sync (${payload.platform}) — Run ${payload.runId}`;

  // Plain-text fallback
  const textLines = [
    `Status:     ${payload.status}`,
    `Run ID:     ${payload.runId}`,
    `Platform:   ${payload.platform}`,
    `Discovered: ${payload.discovered}`,
    `Created:    ${payload.created}`,
    `Updated:    ${payload.updated}`,
    `Unchanged:  ${payload.unchanged}`,
    `Orphaned:   ${payload.orphaned}`,
  ];

  if (payload.driftDetails && payload.driftDetails.length > 0) {
    textLines.push("", "--- Drift & Orphan Details ---", ...payload.driftDetails);
  }
  if (payload.errorMessage) {
    textLines.push("", "--- Error ---", payload.errorMessage);
  }

  // HTML table body
  const driftTableRows =
    payload.driftRows && payload.driftRows.length > 0
      ? payload.driftRows
          .map(
            (row) => `
            <tr>
              <td style="padding:6px 10px;border:1px solid #cbd5e1;font-weight:600;">${escapeHtml(row.changeType)}</td>
              <td style="padding:6px 10px;border:1px solid #cbd5e1;">${escapeHtml(row.hostname)}</td>
              <td style="padding:6px 10px;border:1px solid #cbd5e1;font-family:monospace;">${escapeHtml(row.externalId)}</td>
              <td style="padding:6px 10px;border:1px solid #cbd5e1;font-family:monospace;">${escapeHtml(row.changes || "-")}</td>
            </tr>`
          )
          .join("")
      : `<tr><td colspan="4" style="padding:8px 10px;border:1px solid #cbd5e1;color:#64748b;">No drift or orphan events recorded.</td></tr>`;

  const errorBlock = payload.errorMessage
    ? `<h3 style="margin:16px 0 6px;color:#b91c1c;">Error</h3>
       <pre style="background:#fef2f2;border:1px solid #fecaca;padding:10px;border-radius:4px;color:#991b1b;">${escapeHtml(payload.errorMessage)}</pre>`
    : "";

  const html = `
    <div style="font-family:Arial,sans-serif;font-size:13px;color:#0f172a;">
      <h2 style="margin:0 0 10px;">[${escapeHtml(severity)}] VM Inventory Sync — ${escapeHtml(payload.runId)}</h2>

      <table style="border-collapse:collapse;margin-bottom:16px;min-width:340px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:6px 10px;border:1px solid #cbd5e1;">Metric</th>
            <th style="padding:6px 10px;border:1px solid #cbd5e1;">Value</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Status</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${escapeHtml(payload.status)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Platform</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${escapeHtml(payload.platform)}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Discovered</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${payload.discovered}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Created</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${payload.created}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Updated</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${payload.updated}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Unchanged</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${payload.unchanged}</td></tr>
          <tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">Orphaned</td><td style="padding:6px 10px;border:1px solid #cbd5e1;">${payload.orphaned}</td></tr>
        </tbody>
      </table>

      <h3 style="margin:0 0 6px;">Drift &amp; Orphan Changes</h3>
      <table style="border-collapse:collapse;width:100%;max-width:900px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:6px 10px;border:1px solid #cbd5e1;">Change</th>
            <th style="padding:6px 10px;border:1px solid #cbd5e1;">Hostname</th>
            <th style="padding:6px 10px;border:1px solid #cbd5e1;">External ID</th>
            <th style="padding:6px 10px;border:1px solid #cbd5e1;">Field Diffs</th>
          </tr>
        </thead>
        <tbody>
          ${driftTableRows}
        </tbody>
      </table>

      ${errorBlock}
    </div>
  `;

  await transporter.sendMail({
    from: process.env.ALERT_FROM || '"VM Inventory Sync" <vm-sync@localhost>',
    to: process.env.ALERT_TO || "infra-alerts@localhost",
    subject,
    text: textLines.join("\n"),
    html,
  });
}