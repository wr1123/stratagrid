from typing import Any, Literal
from pydantic import BaseModel, Field


class DiagramNode(BaseModel):
    id: str
    kind: Literal["node", "group", "note", "neuron", "ellipsis", "nn_header", "nn_bracket", "formula"] = "node"
    category: str = "general"
    icon: str = "box"
    title: str = "Nodo"
    subtitle: str = ""
    x: float = 100
    y: float = 100
    width: float = 130
    height: float = 96
    accent: str = "#38bdf8"
    badge: str | None = None
    locked: bool = False
    z_index: int = 0
    meta: dict[str, Any] = Field(default_factory=dict)


class DiagramEdge(BaseModel):
    id: str
    source: str
    target: str
    source_port: Literal["top", "right", "bottom", "left"] = "right"
    target_port: Literal["top", "right", "bottom", "left"] = "left"
    routing: Literal["bezier", "orthogonal", "straight"] = "bezier"
    line_style: Literal["solid", "dashed", "dotted", "thick"] = "solid"
    arrow_start: Literal["none", "triangle", "stealth", "open", "diamond", "circle"] = "none"
    arrow_end: Literal["none", "triangle", "stealth", "open", "diamond", "circle"] = "stealth"
    label: str = ""
    color: str | None = None
    animated: bool = False


class DiagramDocument(BaseModel):
    id: str | None = None
    title: str = "Arquitectura sin título"
    subtitle: str = ""
    theme: Literal["dark", "light"] = "dark"
    grid_size: int = 20
    nodes: list[DiagramNode] = Field(default_factory=list)
    edges: list[DiagramEdge] = Field(default_factory=list)
