import type { WorkspaceEngine } from "./inkEngine";

// Module-level engine instance access for UI components (TopBar zoom reset,
// keyboard shortcuts, paste handling) without prop drilling.
let engineInstance: WorkspaceEngine | null = null;

export function setEngineInstance(engine: WorkspaceEngine | null): void {
  engineInstance = engine;
}

export function getEngineInstance(): WorkspaceEngine | null {
  return engineInstance;
}
