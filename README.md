# Map Mistake Fixer

A clean GIS troubleshooting dashboard for diagnosing screenshots from QGIS, ArcGIS, and Google Earth Engine.

## Features

- Screenshot upload with drag-and-drop
- Software selector for QGIS, ArcGIS, and Google Earth Engine
- Local screenshot clue scan
- Diagnosis card with likely issue and why it happened
- Step-by-step fix instructions
- Corrected Google Earth Engine JavaScript templates for code-related issues
- Responsive dashboard layout

## Run Locally

```bash
npm install
npm run dev
```

## Test

```bash
npm test
```

Unit tests cover the diagnosis rules in `src/diagnosis.js`.

## Build

```bash
npm run build
```

## Tech Stack

- React
- Vite
- Lucide React
- Vitest (unit tests)
