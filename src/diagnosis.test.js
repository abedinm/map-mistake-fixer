import { describe, expect, it } from 'vitest'
import { classifyIssue, diagnosisFor } from './diagnosis.js'

const classify = (software, symptomText = '', extra = {}) =>
  classifyIssue({ software, clues: null, symptomText, fileName: '', ...extra })

const ALL_ISSUES = [
  'qgis-crs', 'qgis-geometry', 'qgis-render', 'qgis-general',
  'arcgis-projection', 'arcgis-portal', 'arcgis-fields', 'arcgis-visibility', 'arcgis-general',
  'gee-collection', 'gee-band', 'gee-client', 'gee-export', 'gee-blank', 'gee-general',
]

describe('classifyIssue — QGIS', () => {
  it('spots a CRS mismatch from the error text', () => {
    expect(classify('QGIS', 'Layers misaligned, wrong place after setting EPSG:4326')).toBe('qgis-crs')
  })

  it('spots a CRS mismatch from the file name', () => {
    expect(classify('QGIS', '', { fileName: 'projection-shift.png' })).toBe('qgis-crs')
  })

  it('treats a mostly blue screenshot as a CRS problem', () => {
    expect(classify('QGIS', '', { clues: { blueRatio: 0.3 } })).toBe('qgis-crs')
  })

  it('spots invalid geometry', () => {
    expect(classify('QGIS', 'Feature has invalid geometry, self-intersection')).toBe('qgis-geometry')
  })

  it('spots a layer that is not drawing', () => {
    expect(classify('QGIS', 'Layer is not showing, canvas stays blank')).toBe('qgis-render')
  })

  it('falls back to the general QGIS checklist', () => {
    expect(classify('QGIS')).toBe('qgis-general')
  })
})

describe('classifyIssue — ArcGIS', () => {
  it('spots a projection problem', () => {
    expect(classify('ArcGIS', 'Data is offset, coordinate system looks wrong')).toBe('arcgis-projection')
  })

  it('spots a portal or token problem', () => {
    expect(classify('ArcGIS', 'Token expired, please sign in to the portal')).toBe('arcgis-portal')
  })

  it('spots a field or join problem', () => {
    expect(classify('ArcGIS', 'Join failed: attribute field type mismatch')).toBe('arcgis-fields')
  })

  it('spots a visibility problem', () => {
    expect(classify('ArcGIS', 'Layer is invisible at this scale')).toBe('arcgis-visibility')
  })

  it('falls back to the general ArcGIS checklist', () => {
    expect(classify('ArcGIS')).toBe('arcgis-general')
  })
})

describe('classifyIssue — Google Earth Engine', () => {
  const GEE = 'Google Earth Engine'

  it('spots wrong band names', () => {
    expect(classify(GEE, "Image.select: Pattern 'B4' did not match any bands")).toBe('gee-band')
  })

  it('spots client/server misuse', () => {
    expect(classify(GEE, 'getInfo() called inside a mapped function')).toBe('gee-client')
  })

  it('spots an ImageCollection mistake', () => {
    expect(classify(GEE, 'ImageCollection.clip is not a function')).toBe('gee-collection')
  })

  it('treats a dark, editor-like screenshot as a code problem', () => {
    expect(classify(GEE, '', { clues: { darkRatio: 0.5 } })).toBe('gee-collection')
  })

  it('spots an export problem', () => {
    expect(classify(GEE, 'Export to Drive timed out')).toBe('gee-export')
  })

  it('sends export errors to the export fix even though they say "error"', () => {
    expect(classify(GEE, 'Error: Export too large: specified 2000000000 pixels (max: 100000000). ' +
      'Specify higher maxPixels value if you intend to export a large area.')).toBe('gee-export')
    expect(classify(GEE, 'Export.image.toDrive failed with an error in the Tasks tab')).toBe('gee-export')
    expect(classify(GEE, 'Too many pixels in the region', { clues: { darkRatio: 0.5 } })).toBe('gee-export')
  })

  it('still prefers the band fix when an export fails on a missing band', () => {
    expect(classify(GEE, "Export failed: Image.select: Pattern 'B4' did not match any bands")).toBe('gee-band')
  })

  it('spots a blank map', () => {
    expect(classify(GEE, 'The map stays blank after running')).toBe('gee-blank')
  })

  it('falls back to the general GEE checklist', () => {
    expect(classify(GEE)).toBe('gee-general')
  })
})

describe('diagnosisFor', () => {
  it.each(ALL_ISSUES)('describes %s with a title, a reason and fix steps', (issue) => {
    const d = diagnosisFor(issue, 'QGIS', null)
    expect(d.issue).toBe(issue)
    expect(d.title).toBeTruthy()
    expect(d.why).toBeTruthy()
    expect(d.steps.length).toBeGreaterThan(0)
  })

  it('attaches corrected code to every Earth Engine diagnosis', () => {
    for (const issue of ALL_ISSUES.filter((i) => i.startsWith('gee-'))) {
      expect(diagnosisFor(issue, 'Google Earth Engine', null).code).toMatch(/\S/)
    }
  })

  it('summarises the screenshot scan when one is available', () => {
    const clues = { dimensions: '1280 x 720', darkRatio: 0.25, brightRatio: 0.5, edgeRatio: 0.1 }
    const d = diagnosisFor('qgis-render', 'QGIS', clues)
    expect(d.visualNote).toContain('1280 x 720')
    expect(d.visualNote).toContain('25% dark UI')
    expect(d.visualNote).toContain('50% bright/blank area')
  })

  it('says so when there is no screenshot scan', () => {
    expect(diagnosisFor('qgis-general', 'QGIS', null).visualNote).toMatch(/unavailable/)
  })
})
