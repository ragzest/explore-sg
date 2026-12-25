import type { Index } from './data/schema';
import { Engine } from './engine/Engine';

// Bare viewer: canvas and labels only. The interface arrives in the next step.
const root = document.getElementById('root')!;
root.innerHTML = '<canvas style="position:fixed;inset:0;width:100%;height:100%"></canvas><div style="position:fixed;inset:0;pointer-events:none"></div>';
const index: Index = await (await fetch('/data/index.json')).json();
const engine = new Engine(root.children[0] as HTMLCanvasElement, root.children[1] as HTMLElement, index, { building: console.log, label: console.log, status: () => {} });
await engine.start();
