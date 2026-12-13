import dotenv from "dotenv";

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3000),
  netboxUrl: (process.env.NETBOX_URL || "http://localhost:8000").replace(/\/$/, ""),
  netboxToken: process.env.NETBOX_TOKEN || "nbt_9PnaM1hSULiP.Do8UgvjTHMkIamPCnzbRc9Vea8eU5Wb0xuaKeJNE",
  redisHost: process.env.REDIS_HOST || "localhost",
  redisPort: Number(process.env.REDIS_PORT || 6379),
  cronSchedule: process.env.CRON_SCHEDULE || "*/5 * * * *",
  webhookAlertUrl: process.env.WEBHOOK_ALERT_URL || ""
};
