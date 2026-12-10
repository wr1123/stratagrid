export const state = {
  title: "Pipeline de Datos · Arquitectura",
  theme: "dark",
  snapToGrid: true,
  gridSize: 20,
  viewport: { x: 0, y: 0, scale: 1 },
  nodes: [],
  edges: [],
  selectedId: null,
  selectedType: null,
  selectedIds: [],
};

let seq = 1;
export function nextId(prefix = "n") {
  return `${prefix}_${Date.now().toString(36)}_${seq++}`;
}

export function snap(val) {
  if (!state.snapToGrid) return Math.round(val);
  return Math.round(val / state.gridSize) * state.gridSize;
}

const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 40;

function snapshot() {
  return JSON.stringify({
    title: state.title,
    nodes: state.nodes,
    edges: state.edges,
  });
}

export function pushHistory() {
  const snapStr = snapshot();
  if (undoStack.length && undoStack[undoStack.length - 1] === snapStr) return;
  undoStack.push(snapStr);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
}

export function undoHistory() {
  if (undoStack.length <= 1) return false;
  const current = undoStack.pop();
  redoStack.push(current);
  const prev = JSON.parse(undoStack[undoStack.length - 1]);
  state.title = prev.title;
  state.nodes = prev.nodes;
  state.edges = prev.edges;
  state.selectedId = null;
  state.selectedType = null;
  state.selectedIds = [];
  return true;
}

export function redoHistory() {
  if (!redoStack.length) return false;
  const nextStr = redoStack.pop();
  undoStack.push(nextStr);
  const next = JSON.parse(nextStr);
  state.title = next.title;
  state.nodes = next.nodes;
  state.edges = next.edges;
  state.selectedId = null;
  state.selectedType = null;
  state.selectedIds = [];
  return true;
}

export function canUndo() { return undoStack.length > 1; }
export function canRedo() { return redoStack.length > 0; }
