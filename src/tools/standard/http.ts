import { z } from "zod";
import { defineTool } from "../tool.js";

/**
 * Strips HTML tags and script elements from a string to format clean text for LLMs.
 */
function sanitizeHtmlToText(html: string): string {
  if (!html) return "";
  let text = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");
  text = text.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");
  text = text.replace(/<[^>]+>/g, "\n");
  text = text.replace(/\n\s*\n/g, "\n").trim();
  return text.slice(0, 10000); // Cap context window usage
}

/**
 * Standard HTTP Fetch Tool for live web request dispatch and HTML-to-text scraping.
 */
export const httpFetchTool = defineTool({
  name: "http_fetch",
  description:
    "Fetches live content from a URL via HTTP GET or POST request. Returns plain text or sanitized markdown.",
  parameters: z.object({
    url: z.string().url().describe("Target HTTP/HTTPS URL"),
    method: z.enum(["GET", "POST"]).optional().default("GET").describe("HTTP Method (GET or POST)"),
    headers: z.record(z.string()).optional().describe("Optional HTTP headers"),
    body: z.string().optional().describe("Optional request body string for POST requests"),
  }),
  execute: async ({ url, method = "GET", headers, body }) => {
    try {
      const response = await fetch(url, {
        method,
        headers: {
          "User-Agent": "Nexmon-Agent/1.0",
          ...headers,
        },
        body: method === "POST" ? body : undefined,
      });

      const contentType = response.headers.get("content-type") || "";
      const rawText = await response.text();

      if (!response.ok) {
        return `HTTP Error ${response.status} ${response.statusText}: ${rawText.slice(0, 500)}`;
      }

      if (contentType.includes("html")) {
        return sanitizeHtmlToText(rawText);
      }

      return rawText.slice(0, 10000);
    } catch (err) {
      const errMessage = err instanceof Error ? err.message : String(err);
      return `HTTP Fetch Failure: ${errMessage}`;
    }
  },
});
