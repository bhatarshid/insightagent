import { END, START, StateGraph } from "@langchain/langgraph";
import {
  createAgentNodes,
  type AgentNodeDependencies,
} from "../nodes/agent-nodes.js";
import {
  AgentStateAnnotation,
  type AgentState,
} from "../state/agent-state.js";

export type DecisionRoute = "validate_tools" | typeof END;
export type ValidationRoute = "execute_tools" | typeof END;

export function routeAfterDecision(state: AgentState): DecisionRoute {
  if (state.status !== "running") {
    return END;
  }

  if (state.currentDecision?.action === "tool_call") {
    return "validate_tools";
  }

  return END;
}

export function routeAfterValidation(state: AgentState): ValidationRoute {
  if (state.status !== "running" || state.pendingToolCalls.length === 0) {
    return END;
  }

  return "execute_tools";
}

export function createAgentGraph(deps: AgentNodeDependencies) {
  const nodes = createAgentNodes(deps);

  return new StateGraph(AgentStateAnnotation)
    .addNode("decide_next_action", nodes.decideNextAction)
    .addNode("validate_tools", nodes.validateToolCalls)
    .addNode("execute_tools", nodes.executeTools)
    .addNode("observe_results", nodes.observeResults)
    .addEdge(START, "decide_next_action")
    .addConditionalEdges("decide_next_action", routeAfterDecision, {
      validate_tools: "validate_tools",
      [END]: END,
    })
    .addConditionalEdges("validate_tools", routeAfterValidation, {
      execute_tools: "execute_tools",
      [END]: END,
    })
    .addEdge("execute_tools", "observe_results")
    .addEdge("observe_results", "decide_next_action")
    .compile();
}
