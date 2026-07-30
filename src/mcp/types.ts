import type { z } from "zod";
import type { RiskLevel } from "../tools/governance.js";
import type { ToolContext } from "../tools/types.js";

/**
 * Standard JSON-RPC 2.0 Request
 */
export interface JSONRPCRequest<T = unknown> {
  jsonrpc: "2.0";
  id: string | number;
  method: string;
  params?: T;
}

/**
 * Standard JSON-RPC 2.0 Notification (no id)
 */
export interface JSONRPCNotification<T = unknown> {
  jsonrpc: "2.0";
  method: string;
  params?: T;
}

/**
 * Standard JSON-RPC 2.0 Response
 */
export interface JSONRPCResponse<T = unknown> {
  jsonrpc: "2.0";
  id: string | number;
  result?: T;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

/**
 * MCP Implementation Info
 */
export interface MCPImplementation {
  name: string;
  version: string;
}

/**
 * MCP Server Capabilities
 */
export interface MCPServerCapabilities {
  tools?: Record<string, unknown>;
  resources?: Record<string, unknown>;
  prompts?: Record<string, unknown>;
  logging?: Record<string, unknown>;
}

/**
 * MCP Initialize Request & Response
 */
export interface MCPInitializeParams {
  protocolVersion: string;
  capabilities: Record<string, unknown>;
  clientInfo: MCPImplementation;
}

export interface MCPInitializeResult {
  protocolVersion: string;
  capabilities: MCPServerCapabilities;
  serverInfo: MCPImplementation;
}

/**
 * MCP Tool Schema Definition returned by `tools/list`
 */
export interface MCPToolDefinition {
  name: string;
  description?: string;
  inputSchema: {
    type: string;
    properties?: Record<string, unknown>;
    required?: string[];
    [key: string]: unknown;
  };
}

export interface MCPToolsListResult {
  tools: MCPToolDefinition[];
  nextCursor?: string;
}

/**
 * MCP Tool Call Request & Response
 */
export interface MCPCallToolParams {
  name: string;
  arguments?: Record<string, unknown>;
}

export interface MCPContentItem {
  type: "text" | "image" | "resource";
  text?: string;
  data?: string;
  mimeType?: string;
  resource?: unknown;
}

export interface MCPCallToolResult {
  content: MCPContentItem[];
  isError?: boolean;
}

/**
 * MCP Resource Item & Result
 */
export interface MCPResourceDefinition {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface MCPResourcesListResult {
  resources: MCPResourceDefinition[];
  nextCursor?: string;
}

export interface MCPReadResourceResult {
  contents: Array<{
    uri: string;
    mimeType?: string;
    text?: string;
    blob?: string;
  }>;
}

/**
 * Options for mapping an MCP tool into a Nexmon Tool
 */
export interface MCPToolAdapterOptions {
  riskLevel?: RiskLevel;
  requiresApproval?: (
    input: Record<string, unknown>,
    context?: ToolContext,
  ) => boolean | Promise<boolean>;
}

/**
 * MCP Client Config Options
 */
export interface MCPClientOptions {
  name?: string;
  version?: string;
  requestTimeoutMs?: number;
}
