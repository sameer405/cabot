# Cabot Hosiery Mills - Production Scheduler

A production scheduling application built for **Cabot Hosiery Mills** on the [RapidCanvas](https://rapidcanvas.ai) platform. It provides an interactive Gantt-chart-based scheduler for managing manufacturing orders across machines, along with capacity analytics and AI-powered insights.

## Features

- **Schedule View** — Drag-and-drop Gantt chart for assigning and sequencing manufacturing orders (MOs) across machines, with changeover tracking, frozen periods, and auto-scheduling
- **Overview Dashboard** — Capacity treemaps, ABC analysis, and key production statistics
- **AskAI** — AI assistant for querying production data using natural language
- **Export** — CSV/Excel export and Protheus ERP integration for order data

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18 + TypeScript |
| Build | Vite |
| UI | Material-UI v7, Tailwind CSS |
| Charts | Plotly.js |
| State | React Context + TanStack Query |
| DnD | @hello-pangea/dnd |
| API | Auto-generated Axios clients (OpenAPI) |

## Getting Started

```bash
# Install dependencies
yarn install

# Start dev server (port 8080)
yarn dev

# Build for production
yarn build

# Lint
yarn lint
```

## License

Proprietary — internal use only.
