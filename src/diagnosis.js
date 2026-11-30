// Diagnosis rules: turn the chosen software, the pasted error text and the
// screenshot's colour clues into one known issue, then describe that issue.
// Kept free of React and the DOM so it can be unit-tested.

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

export function classifyIssue({ software, clues, symptomText, fileName }) {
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
      // Export failures are reported as errors too ("Error: Export too large ...
      // Specify higher maxPixels"), so they also trip codeHints. Send them to
      // the export fix rather than the generic ImageCollection one.
      if (/export|maxpixels|too many pixels|todrive|toasset/.test(text)) return 'gee-export'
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

export function diagnosisFor(issue, software, clues) {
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
