import { z } from "zod";
import { defineTool } from "../tool.js";

/**
 * Standard System Time Tool to retrieve current local/UTC timestamp and formatted time.
 */
export const systemTimeTool = defineTool({
  name: "get_system_time",
  description: "Get the current system date and time",
  riskLevel: "LOW",
  parameters: z.object({
    timezone: z.string().optional().describe("Optional IANA timezone name (e.g. UTC, America/New_York, Asia/Kolkata)"),
  }),
  execute: async ({ timezone }: { timezone?: string } = {}) => {
    const now = new Date();
    try {
      const formattedTime = timezone
        ? now.toLocaleString("en-US", { timeZone: timezone })
        : now.toLocaleString();
      return JSON.stringify({
        iso: now.toISOString(),
        formatted: formattedTime,
        timezone: timezone || "Local System Time",
        timestamp: now.getTime(),
      });
    } catch {
      return JSON.stringify({
        iso: now.toISOString(),
        formatted: now.toLocaleString(),
        timezone: "Local System Time (fallback)",
        timestamp: now.getTime(),
      });
    }
  },
});
