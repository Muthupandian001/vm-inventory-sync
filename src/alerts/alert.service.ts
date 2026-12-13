import fs from "fs/promises";
import path from "path";
import axios from "axios";
import { config } from "../config/env";
import { DriftEvent, SyncSummary } from "../types/vm.types";
import { sendSyncAlert } from "./email.alerter.ts";
export class AlertService {
  private static recentSummaries: SyncSummary[] = [];
  private static recentDrifts: DriftEvent[] = [];

  static async recordAndNotify(summary: SyncSummary): Promise<void> {
    this.recentSummaries.unshift(summary);
    this.recentSummaries = this.recentSummaries.slice(0, 50);

    if (summary.driftEvents.length > 0) {
      this.recentDrifts.unshift(...summary.driftEvents);
      this.recentDrifts = this.recentDrifts.slice(0, 200);
    }

    // Persist structured audit log to logs/audit.jsonl
    const logsDir = path.resolve(process.cwd(), "logs");
    await fs.mkdir(logsDir, { recursive: true });
    await fs.appendFile(
      path.join(logsDir, "audit.jsonl"),
      JSON.stringify(summary) + "\n",
      "utf-8"
    );

    // Console notification with before/after diff visibility
    console.log(
      `[ALERT][${summary.status}] Run=${summary.runId} Platform=${summary.platform} ` +
      `Discovered=${summary.discovered} Created=${summary.created} Updated=${summary.updated} ` +
      `Unchanged=${summary.unchanged} Orphaned=${summary.orphaned}`
    );

    for (const drift of summary.driftEvents) {
      console.log(`  -> DRIFT [${drift.changeType}] ${drift.hostname} (${drift.externalId}):`);
      for (const diff of drift.diffs) {
        console.log(
          `     * ${diff.field}: ${JSON.stringify(diff.previous)} => ${JSON.stringify(diff.current)}`
        );
      }
    }

    // Optional Slack / Teams / Email-bridge Webhook dispatch
    if (config.webhookAlertUrl) {
      try {
        await axios.post(config.webhookAlertUrl, {
          text: `VM Sync [${summary.status}] (${summary.platform}): +${summary.created} created, ~${summary.updated} updated, !${summary.orphaned} orphaned`,
          summary
        });
      } catch (err: any) {
        console.error("[ALERT] Failed to send webhook notification:", err.message);
      }
    }

    // Email Alerts Via Nodemailer
    const driftRows = (summary.driftEvents || []).map((ev) => ({
      changeType: ev.changeType,
      hostname: ev.hostname,
      externalId: ev.externalId,
      changes: (ev.diffs || [])
        .map((d) => `${d.field}: ${JSON.stringify(d.previous)} => ${JSON.stringify(d.current)}`)
        .join(", "),
    }));

    const driftDetails = driftRows.map(
      (r) => `[${r.changeType}] ${r.hostname} (${r.externalId})${r.changes ? ` — ${r.changes}` : ""}`
    );

    try {
      await sendSyncAlert({
        runId: summary.runId,
        platform: summary.platform,
        status: summary.status,
        discovered: summary.discovered,
        created: summary.created,
        updated: summary.updated,
        unchanged: summary.unchanged,
        orphaned: summary.orphaned,
        driftRows,
        driftDetails,
        errorMessage: summary.errorMessage,
      });
    } catch (alertErr) {
      console.warn("[ALERT] Failed to send local email notification:", alertErr);
    }

  }

  static getRecentSummaries(): SyncSummary[] {
    return this.recentSummaries;
  }

  static getRecentDrifts(): DriftEvent[] {
    return this.recentDrifts;
  }
}
