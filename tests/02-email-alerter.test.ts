import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { SyncAlertPayload } from "../src/alerts/email.alerter.ts";

const require = createRequire(import.meta.url);
const nodemailer = require("nodemailer");

const sentMessages: Array<Record<string, unknown>> = [];
const sendMailMock = mock.fn(async (opts: Record<string, unknown>) => {
  sentMessages.push(opts);
  return { messageId: "mock-id" };
});

mock.method(nodemailer, "createTransport", () => ({
  sendMail: sendMailMock,
}));

// Delete cached module so email.alerter.ts picks up the mocked createTransport
delete require.cache[require.resolve("../src/alerts/email.alerter.ts")];
const { sendSyncAlert } = require("../src/alerts/email.alerter.ts") as {
  sendSyncAlert: (payload: SyncAlertPayload) => Promise<void>;
};

describe("sendSyncAlert (src/alerts/email.alerter.ts)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    sentMessages.length = 0;
    sendMailMock.mock.resetCalls();
    process.env.ALERTS_ENABLED = "true";
    process.env.ALERT_ON_NO_CHANGE = "false";
    process.env.ALERT_FROM = "vm-sync@localhost";
    process.env.ALERT_TO = "infra-alerts@localhost";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  const basePayload: SyncAlertPayload = {
    runId: "sync-test-100",
    platform: "all",
    status: "SUCCESS",
    discovered: 6,
    created: 0,
    updated: 0,
    unchanged: 6,
    orphaned: 0,
    driftRows: [],
    driftDetails: [],
  };

  it("suppresses all emails when ALERTS_ENABLED=false", async () => {
    process.env.ALERTS_ENABLED = "false";
    await sendSyncAlert({ ...basePayload, status: "FAILED", errorMessage: "Boom" });
    assert.equal(sentMessages.length, 0);
  });

  it("suppresses no-change email when ALERT_ON_NO_CHANGE=false", async () => {
    process.env.ALERT_ON_NO_CHANGE = "false";
    await sendSyncAlert(basePayload);
    assert.equal(sentMessages.length, 0);
  });

  it("sends [INFO] email on no-change run when ALERT_ON_NO_CHANGE=true", async () => {
    process.env.ALERT_ON_NO_CHANGE = "true";
    await sendSyncAlert(basePayload);
    assert.equal(sentMessages.length, 1);
    assert.match(String(sentMessages[0].subject), /^\[INFO\]/);
  });

  it("sends [DRIFT] email when changes or orphans exist", async () => {
    await sendSyncAlert({
      ...basePayload,
      updated: 1,
      unchanged: 5,
      driftRows: [
        {
          changeType: "UPDATED",
          hostname: "aws-web-01",
          externalId: "i-12345",
          changes: "vcpus: 2 -> 4",
        },
      ],
    });
    assert.equal(sentMessages.length, 1);
    assert.match(String(sentMessages[0].subject), /^\[DRIFT\]/);
    assert.match(String(sentMessages[0].html), /aws-web-01/);
  });

  it("sends [CRITICAL] email with errorMessage when status is FAILED", async () => {
    await sendSyncAlert({
      ...basePayload,
      status: "FAILED",
      unchanged: 0,
      errorMessage: "Invalid authorization header",
    });
    assert.equal(sentMessages.length, 1);
    assert.match(String(sentMessages[0].subject), /^\[CRITICAL\]/);
    assert.match(String(sentMessages[0].html), /Invalid authorization header/);
  });
});