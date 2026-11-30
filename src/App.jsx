import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Code2,
  FileImage,
  Layers,
  Loader2,
  Map,
  MapPinned,
  MonitorCheck,
  RefreshCcw,
  SearchCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import './App.css'

const softwareOptions = ['QGIS', 'ArcGIS', 'Google Earth Engine']

const geeCode = {
  collection:
    `// Corrected Google Earth Engine pattern for image collections
var roi = /* color: #d63000 */ ee.Geometry.Point([90.4125, 23.8103]).buffer(10000);

var collection = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(roi)
  .filterDate('2024-01-01', '2024-12-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20));

var image = collection.median().clip(roi);

Map.centerObject(roi, 11);
Map.addLayer(image, {bands: ['B4', 'B3', 'B2'], min: 0, max: 3000}, 'Sentinel-2 median');`,
  band:
    `// Corrected band selection and visualization
var image = ee.Image('LANDSAT/LC08/C02/T1_L2/LC08_044034_20210508');

var scaled = image.select(['SR_B4', 'SR_B3', 'SR_B2'])
  .multiply(0.0000275)
  .add(-0.2);

Map.centerObject(image.geometry(), 9);
Map.addLayer(scaled, {bands: ['SR_B4', 'SR_B3', 'SR_B2'], min: 0, max: 0.3}, 'True color');`,
  clientServer:
    `// Corrected client/server pattern
var roi = ee.Geometry.Point([90.4125, 23.8103]).buffer(10000);
var image = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(roi)
  .filterDate('2024-01-01', '2024-03-01')
  .median()
  .clip(roi);

var ndvi = image.normalizedDifference(['B8', 'B4']).rename('NDVI');

Map.centerObject(roi, 11);
Map.addLayer(ndvi, {min: 0, max: 0.8, palette: ['brown', 'yellow', 'green']}, 'NDVI');`,
}

function analyzePixels(fileUrl) {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      const width = 120
      const height = Math.max(1, Math.round((image.height / image.width) * width))
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0, width, height)
      const data = context.getImageData(0, 0, width, height).data
      let dark = 0
      let bright = 0
      let green = 0
      let blue = 0
      let red = 0
      let edgeLike = 0

      for (let index = 0; index < data.length; index += 4) {
        const r = data[index]
        const g = data[index + 1]
        const b = data[index + 2]
        const avg = (r + g + b) / 3
        if (avg < 55) dark += 1
        if (avg > 220) bright += 1
        if (g > r + 25 && g > b + 20) green += 1
        if (b > r + 20 && b > g + 10) blue += 1
        if (r > g + 35 && r > b + 35) red += 1
        if (Math.abs(r - g) + Math.abs(g - b) + Math.abs(b - r) > 90) edgeLike += 1
      }

      const total = data.length / 4
      resolve({
        aspect: image.width / image.height,
        darkRatio: dark / total,
        brightRatio: bright / total,
        greenRatio: green / total,
        blueRatio: blue / total,
        redRatio: red / total,
        edgeRatio: edgeLike / total,
        dimensions: `${image.width} x ${image.height}`,
      })
    }
    image.onerror = () => resolve(null)
    image.src = fileUrl
  })
}

function classifyIssue({ software, clues, symptomText, fileName }) {
  const text = `${symptomText} ${fileName}`.toLowerCase()
  const visual = clues || {}
  const codeHints = /error|undefined|function|map\.|imagecollection|ee\.|band|clip|filter|collection|javascript|line/.test(text)
  const crsHints = /crs|projection|coordinate|datum|epsg|shift|misalign|wrong place|offset/.test(text)
  const layerHints = /blank|white|not showing|invisible|empty|no layer|transparent|symbology|renderer/.test(text)
  const dataHints = /invalid geometry|geometry|topology|self.?intersect|field|attribute|join|null/.test(text)
  const exportHints = /export|download|drive|task|scale|maxpixels|timeout/.test(text)

  if (software === 'Google Earth Engine') {
    if (codeHints || visual.darkRatio > 0.38) {
      if (/band|b4|b3|b2|select|pattern/.test(text)) return 'gee-band'
      if (/getinfo|client|server|computedobject|mapped function/.test(text)) return 'gee-client'
      return 'gee-collection'
    }
    if (exportHints) return 'gee-export'
    if (layerHints || visual.brightRatio > 0.52) return 'gee-blank'
    return 'gee-general'
  }

  if (software === 'QGIS') {
    if (crsHints || visual.blueRatio > 0.2) return 'qgis-crs'
    if (dataHints) return 'qgis-geometry'
    if (layerHints || visual.brightRatio > 0.55) return 'qgis-render'
    return 'qgis-general'
  }

  if (crsHints) return 'arcgis-projection'
  if (/license|portal|sign in|online|service|token/.test(text)) return 'arcgis-portal'
  if (dataHints) return 'arcgis-fields'
  if (layerHints || visual.brightRatio > 0.55) return 'arcgis-visibility'
  return 'arcgis-general'
}

function diagnosisFor(issue, software, clues) {
  const visualNote = clues
    ? `Screenshot scan: ${clues.dimensions}, ${Math.round(clues.darkRatio * 100)}% dark UI, ${Math.round(clues.brightRatio * 100)}% bright/blank area, ${Math.round(clues.edgeRatio * 100)}% high-contrast map/code detail.`
    : 'Screenshot scan unavailable. Diagnosis uses software choice and pasted visible text.'

  const base = {
    confidence: 'Medium',
    visualNote,
  }

  const library = {
    'qgis-crs': {
      title: 'Likely CRS or projection mismatch',
      why: 'Layers are drawing in different coordinate reference systems, or one layer has the wrong CRS assigned instead of being reprojected.',
      steps: [
        'Check the project CRS in the bottom-right QGIS status bar.',
        'Right-click each layer, open Properties, and inspect Source CRS.',
        'If the CRS is assigned incorrectly, use Set Layer CRS only to fix metadata.',
        'If the CRS is correct but differs from the project, export the layer with Save Features As and choose the target CRS.',
        'Zoom to layer after reprojection and compare against a trusted basemap.',
      ],
    },
    'qgis-geometry': {
      title: 'Likely invalid geometry or topology problem',
      why: 'QGIS tools can fail when polygons self-intersect, rings are invalid, or geometries contain null shapes.',
      steps: [
        'Open Processing Toolbox and run Check validity on the problem layer.',
        'Run Fix geometries and save the output as a new GeoPackage layer.',
        'Re-run the failed operation on the fixed output.',
        'If joins fail, confirm the join fields have matching data types and no hidden spaces.',
      ],
    },
    'qgis-render': {
      title: 'Layer exists but is not visible',
      why: 'The layer may be outside the current extent, scale-dependent visibility may be enabled, or symbology may be transparent.',
      steps: [
        'Right-click the layer and choose Zoom to Layer.',
        'Check that the layer checkbox is enabled and above opaque layers.',
        'Open Layer Styling and reset opacity, fill, stroke, and color ramp.',
        'Disable scale-dependent visibility in Layer Properties.',
        'Use Identify Features to confirm features exist in the current view.',
      ],
    },
    'qgis-general': {
      title: 'Likely data source, CRS, or styling issue',
      why: 'Most QGIS display problems come from missing data paths, CRS mismatch, invalid geometries, or invisible styling.',
      steps: [
        'Check the Layers panel for warning icons or broken paths.',
        'Zoom to the layer and verify feature count in the attribute table.',
        'Confirm project CRS and layer CRS.',
        'Reset symbology and opacity.',
        'Run Check validity if processing tools fail.',
      ],
    },
    'arcgis-projection': {
      title: 'Likely projection or transformation issue',
      why: 'ArcGIS can display layers offset when a layer has the wrong spatial reference or a required geographic transformation is missing.',
      steps: [
        'Open Map Properties and check the coordinate system.',
        'Open Layer Properties and confirm the source spatial reference.',
        'Use Define Projection only if the dataset metadata is wrong.',
        'Use Project to create a reprojected copy when converting coordinates.',
        'Set an appropriate geographic transformation if ArcGIS prompts for one.',
      ],
    },
    'arcgis-portal': {
      title: 'Likely portal, token, or service access issue',
      why: 'Hosted layers and basemaps can fail when the user is signed out, the service token expired, or the layer is not shared.',
      steps: [
        'Confirm you are signed in to the correct ArcGIS organization.',
        'Open the service item page and verify sharing permissions.',
        'Refresh the layer connection or remove and re-add the service.',
        'Check whether the service is stopped, private, or blocked by network settings.',
      ],
    },
    'arcgis-fields': {
      title: 'Likely field, join, or schema problem',
      why: 'ArcGIS tools often fail when fields have incompatible types, reserved names, null values, or stale joins.',
      steps: [
        'Open the attribute table and check field names, types, and null values.',
        'Remove stale joins and relates, then rebuild the join.',
        'Use Calculate Field to create a clean join key.',
        'Export features to a fresh feature class before running geoprocessing.',
      ],
    },
    'arcgis-visibility': {
      title: 'Layer visibility or drawing order problem',
      why: 'A layer may be hidden by scale range, definition query, transparency, drawing order, or an empty selection/filter.',
      steps: [
        'Right-click the layer and choose Zoom To Layer.',
        'Clear definition queries, display filters, and selections.',
        'Check min/max scale visibility.',
        'Move the layer above basemaps and opaque polygons.',
        'Reset symbology or choose a high-contrast renderer.',
      ],
    },
    'arcgis-general': {
      title: 'Likely map display or geoprocessing setup issue',
      why: 'ArcGIS issues commonly come from projection metadata, filters, portal access, field schema, or layer visibility.',
      steps: [
        'Check layer warnings in the Contents pane.',
        'Verify spatial reference and transformations.',
        'Clear filters, selections, and definition queries.',
        'Export to a fresh local feature class if geoprocessing fails.',
        'Review the Geoprocessing history message for the first real error.',
      ],
    },
    'gee-collection': {
      title: 'Likely ImageCollection filtering or clipping mistake',
      why: 'GEE layers often show blank or throw errors when the collection is empty, date/filter bounds exclude all images, or clip is applied before reducing a collection.',
      steps: [
        'Print the collection size before visualization.',
        'Apply filterBounds and filterDate before reducing.',
        'Use median, mosaic, or first to convert ImageCollection to Image.',
        'Clip the final image, not the raw collection.',
        'Center the map on the region of interest.',
      ],
      code: geeCode.collection,
    },
    'gee-band': {
      title: 'Likely wrong band names or visualization range',
      why: 'Different datasets use different band names and scaling factors. Selecting B4/B3/B2 from a Landsat Collection 2 SR image, for example, will fail.',
      steps: [
        'Print image.bandNames() to inspect exact band names.',
        'Use the dataset documentation for scaling factors.',
        'Select bands that exist in the chosen dataset.',
        'Set min/max visualization values that match scaled reflectance.',
      ],
      code: geeCode.band,
    },
    'gee-client': {
      title: 'Likely client/server object misuse',
      why: 'Earth Engine objects are server-side. Errors happen when getInfo, JavaScript if statements, or client-side loops are used inside mapped server functions.',
      steps: [
        'Avoid getInfo inside map functions.',
        'Use ee.Algorithms.If, filters, reducers, and mapped server-side functions.',
        'Keep Map.addLayer outside collection.map callbacks.',
        'Build derived images with ee.Image methods, then visualize the final image.',
      ],
      code: geeCode.clientServer,
    },
    'gee-export': {
      title: 'Likely export scale, region, or maxPixels issue',
      why: 'GEE exports fail when the region is too large, scale is too fine, maxPixels is too low, or the exported object is not an image.',
      steps: [
        'Export a single ee.Image, not an ImageCollection.',
        'Define a clear region geometry.',
        'Use a realistic scale for the dataset resolution.',
        'Increase maxPixels when exporting large rasters.',
        'Check the Tasks tab for the full export error.',
      ],
      code: `Export.image.toDrive({
  image: image,
  description: 'fixed_export',
  folder: 'GEE_exports',
  region: roi,
  scale: 30,
  maxPixels: 1e13
});`,
    },
    'gee-blank': {
      title: 'Likely blank map from empty collection or wrong visualization',
      why: 'The script may run without errors but draw a blank map if filters return zero images, the map is centered elsewhere, or min/max values hide the layer.',
      steps: [
        'Print collection.size() and confirm it is greater than zero.',
        'Relax date, cloud, or region filters.',
        'Use Map.centerObject(roi) after defining the region.',
        'Try broad min/max values and a simple palette.',
      ],
      code: geeCode.collection,
    },
    'gee-general': {
      title: 'Likely GEE script setup issue',
      why: 'Common GEE problems come from empty collections, wrong band names, client/server confusion, or export parameters.',
      steps: [
        'Read the first red console error carefully.',
        'Print intermediate objects: collection size, band names, geometry, and image type.',
        'Reduce ImageCollections to Images before visualization/export.',
        'Confirm dataset band names and scale factors.',
        'Center the map and use simple visualization settings first.',
      ],
      code: geeCode.collection,
    },
  }

  return { software, issue, ...base, ...library[issue] }
}

function App() {
  const [software, setSoftware] = useState('QGIS')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [symptomText, setSymptomText] = useState('')
  const [clues, setClues] = useState(null)
  const [diagnosis, setDiagnosis] = useState(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const inputRef = useRef(null)
  const scanIdRef = useRef(0)

  const canAnalyze = Boolean(preview)

  // Each preview is an object URL holding the whole image in memory; release
  // it as soon as it is replaced or cleared.
  useEffect(() => {
    if (!preview) return undefined
    return () => URL.revokeObjectURL(preview)
  }, [preview])

  const visualClues = useMemo(() => {
    if (!clues) return ['Upload a screenshot to scan visual clues.']
    const notes = [`Image size: ${clues.dimensions}`]
    if (clues.darkRatio > 0.35) notes.push('Dark editor-like area detected')
    if (clues.brightRatio > 0.5) notes.push('Large blank/white area detected')
    if (clues.redRatio > 0.05) notes.push('Red warning/error color detected')
    if (clues.greenRatio > 0.12) notes.push('Map/vegetation-like colors detected')
    if (clues.edgeRatio > 0.28) notes.push('High contrast UI/code detail detected')
    return notes
  }, [clues])

  const handleFile = async (selectedFile) => {
    if (!selectedFile) return
    const url = URL.createObjectURL(selectedFile)
    setFile(selectedFile)
    setPreview(url)
    setDiagnosis(null)
    setClues(null)
    const scanId = ++scanIdRef.current
    const scanned = await analyzePixels(url)
    // A newer upload (or a reset) may have happened while this one was being
    // scanned; only the latest scan may set the clues.
    if (scanId === scanIdRef.current) setClues(scanned)
  }

  const reset = () => {
    scanIdRef.current += 1
    setPreview('')
    setFile(null)
    setClues(null)
    setDiagnosis(null)
  }

  const analyze = async () => {
    if (!preview) return
    setIsAnalyzing(true)
    window.setTimeout(() => {
      const issue = classifyIssue({
        software,
        clues,
        symptomText,
        fileName: file?.name || '',
      })
      setDiagnosis(diagnosisFor(issue, software, clues))
      setIsAnalyzing(false)
    }, 480)
  }

  const copyCode = async () => {
    if (diagnosis?.code) await navigator.clipboard.writeText(diagnosis.code)
  }

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand">
          <span><MapPinned size={24} /></span>
          <div>
            <strong>Map Mistake Fixer</strong>
            <small>GIS screenshot diagnosis for students and analysts</small>
          </div>
        </div>
        <div className="status">
          {isAnalyzing ? <Loader2 className="spin" size={16} /> : <SearchCheck size={16} />}
          {diagnosis ? 'Diagnosis ready' : 'Ready to inspect'}
        </div>
      </header>

      <section className="hero">
        <div>
          <span className="eyebrow"><Sparkles size={16} /> GIS troubleshooting assistant</span>
          <h1>Upload a map problem. Get the likely cause and fix steps.</h1>
          <p>
            Choose QGIS, ArcGIS, or Google Earth Engine, upload a screenshot, and get a practical
            diagnosis with the reason it happened and the exact steps to repair it.
          </p>
        </div>
        <div className="hero-metrics">
          <span><Layers size={18} /> CRS and layer issues</span>
          <span><Code2 size={18} /> GEE JavaScript fixes</span>
          <span><MonitorCheck size={18} /> Screenshot clue scan</span>
        </div>
      </section>

      <section className="dashboard">
        <aside className="control-stack">
          <section className="card upload-card">
            <div className="card-head">
              <h2><UploadCloud size={19} /> Upload screenshot</h2>
              <button className="mini" onClick={() => inputRef.current?.click()}>
                <FileImage size={15} /> Browse
              </button>
            </div>
            <button
              className={`dropzone ${preview ? 'has-file' : ''}`}
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                handleFile(event.dataTransfer.files[0])
              }}
            >
              {preview ? (
                <img src={preview} alt="Uploaded GIS problem screenshot" />
              ) : (
                <span>
                  <UploadCloud size={34} />
                  Drop a QGIS, ArcGIS, or GEE screenshot here
                </span>
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                handleFile(event.target.files[0])
                // Clear the input so choosing the same file again (e.g. after
                // Reset) still fires a change event.
                event.target.value = ''
              }}
            />
          </section>

          <section className="card">
            <h2><Map size={19} /> Software</h2>
            <div className="software-grid">
              {softwareOptions.map((option) => (
                <button
                  key={option}
                  className={software === option ? 'active' : ''}
                  onClick={() => {
                    setSoftware(option)
                    setDiagnosis(null)
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          </section>

          <section className="card">
            <h2><Clipboard size={19} /> Visible error text</h2>
            <textarea
              value={symptomText}
              onChange={(event) => setSymptomText(event.target.value)}
              placeholder="Optional but helpful: paste visible error text, tool message, or what looks wrong..."
            />
            <button className="analyze" onClick={analyze} disabled={!canAnalyze || isAnalyzing}>
              {isAnalyzing ? <Loader2 className="spin" size={18} /> : <SearchCheck size={18} />}
              Analyze screenshot
            </button>
          </section>
        </aside>

        <section className="results">
          <section className="card clue-card">
            <div className="card-head">
              <h2><AlertTriangle size={19} /> Screenshot clues</h2>
              <button
                className="mini"
                onClick={reset}
              >
                <RefreshCcw size={15} /> Reset
              </button>
            </div>
            <div className="clue-list">
              {visualClues.map((clue) => <span key={clue}>{clue}</span>)}
            </div>
          </section>

          {diagnosis ? (
            <Diagnosis diagnosis={diagnosis} onCopyCode={copyCode} />
          ) : (
            <section className="empty-state">
              <SearchCheck size={42} />
              <h2>Diagnosis card will appear here</h2>
              <p>
                Upload a screenshot, choose the GIS software, add any visible error text, then run
                the analysis.
              </p>
            </section>
          )}
        </section>
      </section>
    </main>
  )
}

function Diagnosis({ diagnosis, onCopyCode }) {
  return (
    <section className="diagnosis-grid">
      <article className="diagnosis-card">
        <span className="pill">{diagnosis.software}</span>
        <h2>{diagnosis.title}</h2>
        <p>{diagnosis.why}</p>
        <div className="confidence">
          <CheckCircle2 size={18} />
          Confidence: {diagnosis.confidence}
        </div>
        <small>{diagnosis.visualNote}</small>
      </article>

      <article className="fix-card">
        <h2>Step-by-step fix</h2>
        <ol>
          {diagnosis.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </article>

      {diagnosis.code && (
        <article className="code-card">
          <div className="card-head">
            <h2><Code2 size={19} /> Corrected GEE JavaScript</h2>
            <button className="mini" onClick={onCopyCode}>
              <Clipboard size={15} /> Copy
            </button>
          </div>
          <pre>{diagnosis.code}</pre>
        </article>
      )}
    </section>
  )
}

export default App
