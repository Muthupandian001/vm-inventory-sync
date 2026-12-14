import dotenv from "dotenv";

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3000),
  netboxUrl: (process.env.NETBOX_URL || "http://localhost:8000").replace(/\/$/, ""),
  netboxToken: process.env.NETBOX_TOKEN || "nbt_Fo8TEFja6eaE.8qMEqHmt1ytUUeXlIbbB5Lsaknwd2Hp3rH9FR8jm",
  redisHost: process.env.REDIS_HOST || "localhost",
  redisPort: Number(process.env.REDIS_PORT || 6379),
  cronSchedule: process.env.CRON_SCHEDULE || "*/5 * * * *",
  webhookAlertUrl: process.env.WEBHOOK_ALERT_URL || ""
};
