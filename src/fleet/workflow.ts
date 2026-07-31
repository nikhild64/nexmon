import type { Agent } from "../core/agent.js";
import type { LLMUsage } from "../providers/base.js";
import type { WorkflowEdge, WorkflowNode, WorkflowRunResult, WorkflowState } from "./types.js";

export const END_NODE = "__END__";

/**
 * AgentWorkflow provides a DAG graph-based workflow engine for deterministic agent & function pipelines.
 */
export class AgentWorkflow {
  private nodes: Map<string, WorkflowNode> = new Map();
  private edges: Map<string, Array<WorkflowEdge["to"]>> = new Map();
  private entryPoint?: string;
  private finishPoint?: string;

  /**
   * Add a node to the workflow graph. Node can be an Agent or a state handler function.
   */
  addNode(
    id: string,
    executable: Agent | ((state: WorkflowState) => Promise<WorkflowState> | WorkflowState),
  ): this {
    if (this.nodes.has(id)) {
      throw new Error(`Workflow node '${id}' is already defined.`);
    }

    if (typeof executable === "function") {
      this.nodes.set(id, { id, handler: executable });
    } else {
      this.nodes.set(id, { id, agent: executable });
    }

    if (!this.entryPoint) {
      this.entryPoint = id;
    }
    return this;
  }

  /**
   * Add a static directed edge from one node to another.
   */
  addEdge(from: string, to: string): this {
    if (!this.edges.has(from)) {
      this.edges.set(from, []);
    }
    this.edges.get(from)?.push(to);
    return this;
  }

  /**
   * Add a conditional edge where the next node ID is determined by a routing predicate function.
   */
  addConditionalEdge(
    from: string,
    router: (state: WorkflowState) => string | Promise<string>,
  ): this {
    if (!this.edges.has(from)) {
      this.edges.set(from, []);
    }
    this.edges.get(from)?.push(router);
    return this;
  }

  /**
   * Set explicit entry point node ID.
   */
  setEntryPoint(nodeId: string): this {
    if (!this.nodes.has(nodeId)) {
      throw new Error(`Entry point node '${nodeId}' does not exist in workflow graph.`);
    }
    this.entryPoint = nodeId;
    return this;
  }

  /**
   * Set explicit finish point node ID.
   */
  setFinishPoint(nodeId: string): this {
    this.finishPoint = nodeId;
    return this;
  }

  /**
   * Execute the workflow starting from entryPoint until END_NODE or no outgoing edges.
   */
  async run(initialState: WorkflowState = {}): Promise<WorkflowRunResult> {
    if (!this.entryPoint || !this.nodes.has(this.entryPoint)) {
      throw new Error("Cannot execute workflow: No valid entry point node set.");
    }

    const state: WorkflowState = { ...initialState };
    const executedNodes: string[] = [];
    const totalUsage: LLMUsage = {
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
    };

    let currentNodeId: string | undefined = this.entryPoint;
    const maxSteps = 100;
    let stepCount = 0;

    try {
      while (currentNodeId && currentNodeId !== END_NODE && stepCount < maxSteps) {
        if (this.finishPoint && executedNodes.includes(this.finishPoint)) {
          break;
        }

        const node = this.nodes.get(currentNodeId);
        if (!node) {
          throw new Error(`Node '${currentNodeId}' not found during workflow execution.`);
        }

        executedNodes.push(currentNodeId);
        stepCount++;

        // Execute node logic
        if (node.handler) {
          const nextPartialState = await node.handler(state);
          if (nextPartialState && typeof nextPartialState === "object") {
            Object.assign(state, nextPartialState);
          }
        } else if (node.agent) {
          const prompt =
            typeof state.input === "string"
              ? state.input
              : `Execute task for node '${currentNodeId}'. Current state: ${JSON.stringify(state)}`;

          const result = await node.agent.run({ prompt });
          state[`${currentNodeId}_output`] = result.text;
          state.lastOutput = result.text;

          if (result.usage) {
            totalUsage.prompt_tokens =
              (totalUsage.prompt_tokens || 0) + (result.usage.prompt_tokens || 0);
            totalUsage.completion_tokens =
              (totalUsage.completion_tokens || 0) + (result.usage.completion_tokens || 0);
            totalUsage.total_tokens =
              (totalUsage.total_tokens || 0) + (result.usage.total_tokens || 0);
          }
        }

        if (this.finishPoint && currentNodeId === this.finishPoint) {
          break;
        }

        // Determine next node from edges
        const outgoingEdges = this.edges.get(currentNodeId);
        if (!outgoingEdges || outgoingEdges.length === 0) {
          break;
        }

        const firstEdge = outgoingEdges[0];
        if (typeof firstEdge === "function") {
          currentNodeId = await firstEdge(state);
        } else {
          currentNodeId = firstEdge;
        }
      }

      return {
        status: "completed",
        finalState: state,
        executedNodes,
        totalUsage,
      };
    } catch (err) {
      const errMessage = err instanceof Error ? err.message : String(err);
      return {
        status: "failed",
        finalState: state,
        executedNodes,
        totalUsage,
        error: errMessage,
      };
    }
  }
}
