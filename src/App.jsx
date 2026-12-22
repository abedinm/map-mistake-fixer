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
import { classifyIssue, diagnosisFor } from './diagnosis.js'
import './App.css'

const softwareOptions = ['QGIS', 'ArcGIS', 'Google Earth Engine']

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

function App() {
  const [software, setSoftware] = useState('QGIS')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [symptomText, setSymptomText] = useState('')
  const [clues, setClues] = useState(null)
  const [uploadError, setUploadError] = useState('')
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
    // The file picker filters by accept="image/*", but dragging a file onto
    // the drop zone bypasses that, so check here as well.
    if (!selectedFile.type.startsWith('image/')) {
      setUploadError(`"${selectedFile.name}" is not an image. Upload a PNG, JPG or WebP screenshot.`)
      return
    }
    setUploadError('')
    const url = URL.createObjectURL(selectedFile)
    setFile(selectedFile)
    setPreview(url)
    setDiagnosis(null)
    setClues(null)
    const scanId = ++scanIdRef.current
    const scanned = await analyzePixels(url)
    // A newer upload (or a reset) may have happened while this one was being
    // scanned; only the latest scan may use the result.
    if (scanId !== scanIdRef.current) return
    if (!scanned) {
      // image type, but the browser could not decode it
      setUploadError(`"${selectedFile.name}" could not be read as an image. Try a PNG or JPG.`)
      setPreview('')
      setFile(null)
      return
    }
    setClues(scanned)
  }

  const reset = () => {
    scanIdRef.current += 1
    setUploadError('')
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
            {uploadError && <p className="upload-error" role="alert">{uploadError}</p>}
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
