import { mkdir, writeFile } from 'node:fs/promises'

const width = 720
const left = 112
const barHeight = 16
const rowHeight = 22
const headerHeight = 90
const groupTitle = 26
const groupGap = 18

// Room for the value after the longest bar
const longestBar = width - left - 96

const styles = `
  text { font: 13px system-ui, -apple-system, 'Segoe UI', sans-serif; fill: #191919 }
  .surface { fill: #ffffff }
  .title { font-size: 17px; font-weight: 600 }
  .group { font-weight: 600 }
  .muted { fill: #666666 }
  .bar { fill: #a8a8a8 }
  .main { fill: #257de0 }
  .axis { stroke: #d4d4d4 }
  @media (prefers-color-scheme: dark) {
    text { fill: #efefef }
    .surface { fill: #191919 }
    .muted { fill: #9c9c9c }
    .bar { fill: #6e6e6e }
    .main { fill: #338ced }
    .axis { stroke: #444444 }
  }`

function escape (text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/**
 * Draws one bar with its name and value, only the end of the bar is rounded
 * @private
 * @sig drawBar : (Bar, Number, Number, String) -> String
 */
function drawBar ({ name, value }, y, scale, highlight) {
  const length = Math.max(value * scale, 4)
  const isMain = name === highlight
  const middle = y + barHeight - 4

  return `
  <text class="${isMain ? 'group' : 'muted'}" x="${left - 10}" y="${middle}" text-anchor="end">${escape(name)}</text>
  <path class="${isMain ? 'main' : 'bar'}" d="M${left} ${y}h${(length - 4).toFixed(1)}q4 0 4 4v${barHeight - 8}q0 4 -4 4H${left}z"/>
  <text class="${isMain ? 'group' : ''}" x="${(left + length + 8).toFixed(1)}" y="${middle}">${escape(value)}</text>`
}

/**
 * Finds the highest value in a list of groups
 * @private
 * @sig findHighest : Group[] -> Number
 */
function findHighest (groups) {
  return Math.max(...groups.flatMap(({ bars }) => bars.map(({ value }) => value)))
}

/**
 * Draws grouped bars as an svg that follows the light or dark mode of the reader
 * @public
 * @sig drawBars : Chart -> String
 * @param {Object} chart What to draw
 * @param {String} chart.title What is being compared
 * @param {String} chart.subtitle The unit, and how to read it
 * @param {String} chart.highlight The name of the bars that stand out
 * @param {Array} chart.groups A list of { title, bars }, where bars is a list of { name, value }
 * @param {Boolean} [chart.hasOwnScales] Set this when the groups have different units, so each one gets its own scale
 * @returns {String} The svg
 */
export function drawBars ({ title, subtitle, highlight, groups, hasOwnScales = false }) {
  const highest = findHighest(groups)
  const heights = groups.map(({ bars }) => groupTitle + bars.length * rowHeight + groupGap)
  const height = headerHeight + heights.reduce((sum, value) => sum + value, 0)

  const drawn = groups.map((group, index) => {
    const top = headerHeight + heights.slice(0, index).reduce((sum, value) => sum + value, 0)
    const first = top + groupTitle - 10
    const scale = longestBar / (hasOwnScales ? findHighest([group]) : highest)
    const bars = group.bars.map((bar, row) => drawBar(bar, first + row * rowHeight, scale, highlight))
    const bottom = first + group.bars.length * rowHeight - (rowHeight - barHeight)

    return `
  <text class="group" x="${left}" y="${top}">${escape(group.title)}</text>${bars.join('')}
  <path class="axis" d="M${left} ${first - 3}V${bottom + 3}"/>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <title>${escape(title)}</title>
  <style>${styles}
  </style>
  <rect class="surface" width="${width}" height="${height}" rx="8"/>
  <text class="title" x="24" y="32">${escape(title)}</text>
  <text class="muted" x="24" y="52">${escape(subtitle)}</text>${drawn.join('')}
</svg>
`
}

/**
 * Draws a chart and saves it in the results folder
 * @public
 * @sig saveBars : (String, Chart) -> Promise undefined
 * @param {String} name The name of the file, without an extension
 * @param {Object} chart The chart to draw, see drawBars
 * @returns {Promise} Resolves once the file is saved
 */
export async function saveBars (name, { subtitle, ...chart }) {
  const folder = new URL('results/', import.meta.url)
  const date = new Date().toISOString().slice(0, 10)

  await mkdir(folder, { recursive: true })
  await writeFile(new URL(`${name}.svg`, folder), drawBars({
    ...chart,
    subtitle: `${subtitle} · Node.js ${process.versions.node} · ${date}`
  }))
  console.log(`\nSaved a graph to benchmarks/results/${name}.svg`)
}
