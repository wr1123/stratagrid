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
};

let seq = 1;
export function nextId(prefix = "n") {
  return `${prefix}_${Date.now().toString(36)}_${seq++}`;
}

export function snap(val) {
  if (!state.snapToGrid) return Math.round(val);
  return Math.round(val / state.gridSize) * state.gridSize;
}
