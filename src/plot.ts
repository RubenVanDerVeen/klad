// Adapter over schets/plot (the shared note-syntax package). 2D
// function-plot payloads and 3D surface/line/vector payloads (plotly) are
// routed inside schets/plot; klad only installs plotly so the lazy import
// resolves.
export { renderPlotBlocks } from "schets/plot";
