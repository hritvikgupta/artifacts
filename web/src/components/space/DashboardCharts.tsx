/**
 * The charts on a dashboard's tiles, drawn with ECharts — the data-visualization skill's library for
 * feature-rich dashboards. One option builder per tile kind; the look (the app's font and ink, hairline
 * grid, square marks, one tooltip style) is shared by all of them. SVG under 1,000 marks, canvas above, as
 * the skill's rendering rule says.
 */
import { useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, BoxplotChart, HeatmapChart, LineChart, PieChart, SankeyChart, ScatterChart, SunburstChart, TreemapChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { LabelLayout } from 'echarts/features'
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers'
import { PALETTES, SCALES } from '@/components/space/DashboardLook'
import type { DashboardLook, ResolvedTile, TileData, TreeNode } from '@/lib/api'

echarts.use([BarChart, BoxplotChart, HeatmapChart, LineChart, PieChart, SankeyChart, ScatterChart, SunburstChart, TreemapChart, AriaComponent, GridComponent, LegendComponent, TooltipComponent, VisualMapComponent, LabelLayout, CanvasRenderer, SVGRenderer])

const FONT = "'Inter Variable', ui-sans-serif, system-ui, sans-serif"
/** A second cue beside color for each series (the skill: never color alone). */
const SHAPES = ['circle', 'rect', 'triangle', 'diamond', 'roundRect', 'pin', 'arrow', 'emptyCircle']

type Option = echarts.EChartsCoreOption
type Params = { name: string; value: unknown; data: Record<string, unknown>; color: string; seriesName: string; seriesIndex: number; dataIndex: number; percent?: number; dataType?: string; treePathInfo?: Array<{ name: string }> }
/** The app's tokens as colors ECharts can work with (it cannot read CSS variables or oklch). */
type Ink = { ink: string; muted: string; line: string; grid: string; surface: string; palette: string[]; scale: string[] | null; font: string }

function rgb(css: string): [number, number, number, number] {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = css
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  return [r, g, b, a / 255]
}
const rgba = ([r, g, b, a]: [number, number, number, number], alpha = a) => `rgba(${r},${g},${b},${+alpha.toFixed(3)})`
const alpha = (css: string, a: number) => rgba(rgb(css), a)
const mix = (from: string, to: string, t: number) => {
  const [p, q] = [rgb(from), rgb(to)]
  return rgba([0, 1, 2].map((i) => Math.round(p[i] + (q[i] - p[i]) * t)).concat(1) as [number, number, number, number])
}
/** Ink or white on a fill, whichever reads better (WCAG contrast). */
function onFill(fill: string, ink: string) {
  const lum = (c: [number, number, number, number]) => c.slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
  const l = lum(rgb(fill))
  return 1.05 / (l + 0.05) >= (l + 0.05) / (lum(rgb(ink)) + 0.05) ? '#ffffff' : ink
}

/** The app's ink and surfaces, and the look's scheme, scale and font. */
function readInk(look: DashboardLook): Ink {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  const surface = rgba(rgb(v('--background') || '#fff'))
  return {
    ink: rgba(rgb(v('--foreground'))),
    muted: rgba(rgb(v('--muted-foreground'))),
    line: rgba(rgb(v('--border'))),
    grid: mix(rgba(rgb(v('--border'))), surface, 0.35),
    surface,
    palette: PALETTES[look.palette ?? 'artifacts']?.colors ?? Array.from({ length: 8 }, (_, i) => rgba(rgb(v(`--chart-${i + 1}`)))),
    scale: SCALES[look.scale ?? 'scheme']?.colors ?? null,
    font: look.font ? `'${look.font}', ${FONT}` : FONT,
  }
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 })
/** Numbers in the sheet's own format: percents when its cells show percents, its currency sign when they all carry one. */
export function formatLike(texts: string[]) {
  const shown = texts.filter(Boolean)
  if (shown.length && shown.every((t) => t.trim().endsWith('%'))) return (v: number) => percent.format(v)
  const bare = shown.map((t) => t.trim().replace(/^[-(]/, ''))
  const sign = bare[0]?.match(/^[^\d\s.,]+/)?.[0] ?? ''
  const prefix = sign && bare.every((t) => t.startsWith(sign)) ? sign : ''
  return (v: number) => `${v < 0 ? '-' : ''}${prefix}${compact.format(Math.abs(v))}`
}

const esc = (s: unknown) => echarts.format.encodeHTML(String(s ?? ''))
function tip(t: Ink) {
  const head = (s: string) => `<div style="font-weight:500;color:${t.ink};margin-bottom:4px">${esc(s)}</div>`
  const row = (color: string, name: string, value: string) =>
    `<div style="display:flex;align-items:center;gap:8px;min-width:150px;line-height:20px"><span style="width:8px;height:8px;flex:none;background:${color}"></span><span style="color:${t.muted}">${esc(name)}</span><span style="margin-left:auto;padding-left:12px;color:${t.ink};font-weight:500;font-variant-numeric:tabular-nums">${esc(value)}</span></div>`
  return { head, row }
}

function base(t: Ink, animate: boolean): Option {
  return {
    animation: animate,
    animationDuration: 500,
    color: t.palette,
    textStyle: { fontFamily: t.font, fontSize: 11, color: t.muted },
    aria: { enabled: true },
    tooltip: {
      confine: true,
      backgroundColor: t.surface,
      borderColor: t.line,
      borderWidth: 1,
      borderRadius: 0,
      padding: [6, 10],
      textStyle: { color: t.ink, fontSize: 12, fontFamily: t.font },
      extraCssText: 'box-shadow:0 4px 14px rgb(0 0 0 / 0.08);',
    },
  }
}
const legend = (t: Ink) => ({ type: 'scroll', top: 0, left: 0, icon: 'rect', itemWidth: 8, itemHeight: 8, itemGap: 16, textStyle: { color: t.muted, fontSize: 11, fontFamily: t.font }, pageIconSize: 9, pageTextStyle: { color: t.muted } })
const grid = (top: number, bottom = 0, contain: 'axisLabel' | 'all' = 'axisLabel') => ({ left: 0, right: 6, top, bottom, outerBoundsMode: 'same', outerBoundsContain: contain })
const categoryAxis = (t: Ink, data: string[]) => ({ type: 'category', data, axisTick: { show: false }, axisLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true, margin: 8 } })
const valueAxis = (t: Ink, format: (v: number) => string) => ({ type: 'value', splitNumber: 4, axisLabel: { color: t.muted, fontSize: 11, formatter: format, margin: 8, hideOverlap: true }, splitLine: { lineStyle: { color: t.grid } }, axisLine: { show: false }, axisTick: { show: false } })

/** Line, area and bar: series over the categories (months, regions). */
function seriesOption(tile: ResolvedTile, data: Extract<TileData, { kind: 'chart' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const many = data.series.length > 1
  const format = formatLike(data.series.flatMap((s) => s.text))
  const bar = tile.kind === 'bar'
  const dots = data.categories.length <= 24
  const categories = categoryAxis(t, data.categories)
  const values = valueAxis(t, format)
  return {
    ...base(t, animate),
    legend: many ? legend(t) : undefined,
    grid: grid(many ? 28 : 6),
    tooltip: {
      ...(base(t, animate).tooltip as object),
      trigger: 'axis',
      axisPointer: bar ? { type: 'shadow', shadowStyle: { color: alpha(t.muted, 0.08) } } : { type: 'line', lineStyle: { color: t.line } },
      formatter: (ps: Params[]) => head(ps[0]?.name ?? '') + ps.map((p) => row(p.color, p.seriesName, data.series[p.seriesIndex]?.text[p.dataIndex] || '—')).join(''),
    },
    xAxis: tile.horizontal ? { ...values, splitNumber: 3 } : { ...categories, boundaryGap: bar },
    yAxis: tile.horizontal ? { ...categories, inverse: true, axisLine: { show: false }, axisLabel: { ...categories.axisLabel, width: 120, overflow: 'truncate' } } : values,
    series: data.series.map((s, i) =>
      bar
        ? {
            type: 'bar',
            name: s.name,
            data: s.values,
            barMaxWidth: 28,
            barGap: '8%',
            stack: tile.stacked ? 'all' : undefined,
            itemStyle: { borderRadius: 0, borderColor: t.surface, borderWidth: tile.stacked ? 1 : 0 },
            emphasis: { focus: 'series' },
          }
        : {
            type: 'line',
            name: s.name,
            data: s.values,
            symbol: SHAPES[i % SHAPES.length],
            symbolSize: 6,
            showSymbol: dots && tile.kind === 'line',
            connectNulls: true,
            lineStyle: { width: 2 },
            stack: tile.kind === 'area' && tile.stacked ? 'all' : undefined,
            areaStyle: tile.kind === 'area' ? { opacity: tile.stacked ? 0.85 : 0.14 } : undefined,
            emphasis: { focus: 'series' },
          },
    ),
  }
}

function pieOption(data: Extract<TileData, { kind: 'chart' }>, t: Ink, animate: boolean): Option {
  const { row } = tip(t)
  const s = data.series[0]
  return {
    ...base(t, animate),
    tooltip: { ...(base(t, animate).tooltip as object), trigger: 'item', formatter: (p: Params) => row(p.color, p.name, `${(p.data.text as string) || p.value} · ${p.percent}%`) },
    series: [
      {
        type: 'pie',
        radius: ['46%', '70%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 0 },
        // Each slice is named on the chart, so its color is never the only cue.
        label: { formatter: '{n|{b}}\n{p|{d}%}', rich: { n: { color: t.ink, fontSize: 11, lineHeight: 15 }, p: { color: t.muted, fontSize: 11, lineHeight: 15 } } },
        labelLine: { length: 8, length2: 8, lineStyle: { color: t.line } },
        labelLayout: { hideOverlap: true },
        emphasis: { scale: false },
        data: data.categories.map((c, i) => ({ name: c, value: s?.values[i] ?? 0, text: s?.text[i] ?? '' })),
      },
    ],
  }
}

function histogramOption(data: Extract<TileData, { kind: 'bins' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const format = formatLike(data.sample)
  const labels = data.bins.map((b) => `${format(b.x0)}–${format(b.x1)}`)
  return {
    ...base(t, animate),
    grid: grid(6),
    tooltip: { ...(base(t, animate).tooltip as object), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: alpha(t.muted, 0.08) } }, formatter: (ps: Params[]) => head(`${data.name}: ${ps[0].name}`) + row(ps[0].color, 'Count', String(ps[0].value)) },
    xAxis: categoryAxis(t, labels),
    yAxis: { ...valueAxis(t, (v) => compact.format(v)), minInterval: 1 },
    series: [{ type: 'bar', name: data.name, data: data.bins.map((b) => b.count), barCategoryGap: '4%', itemStyle: { borderRadius: 0 } }],
  }
}

function boxplotOption(data: Extract<TileData, { kind: 'boxes' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const format = formatLike(data.sample)
  const c = t.palette[0]
  return {
    ...base(t, animate),
    grid: grid(10),
    tooltip: {
      ...(base(t, animate).tooltip as object),
      trigger: 'item',
      formatter: (p: Params) => {
        const b = data.boxes[p.seriesIndex === 0 ? p.dataIndex : (p.value as number[])[0]]
        if (p.seriesIndex === 1) return head(`${b.name}: outlier`) + row(c, 'Value', format((p.value as number[])[1]))
        return head(`${b.name} (${b.n} values)`) + [['Upper whisker', b.high], ['Q3', b.q3], ['Median', b.median], ['Q1', b.q1], ['Lower whisker', b.low]].map(([k, v]) => row(c, k as string, format(v as number))).join('')
      },
    },
    xAxis: categoryAxis(t, data.boxes.map((b) => b.name)),
    yAxis: { ...valueAxis(t, format), scale: true },
    series: [
      { type: 'boxplot', data: data.boxes.map((b) => [b.low, b.q1, b.median, b.q3, b.high]), boxWidth: [10, 44], itemStyle: { color: alpha(c, 0.14), borderColor: c, borderWidth: 1.5 } },
      { type: 'scatter', data: data.boxes.flatMap((b, i) => b.outliers.map((v) => [i, v])), symbolSize: 6, itemStyle: { color: t.surface, borderColor: c, borderWidth: 1.5 } },
    ],
  }
}

function scatterOption(data: Extract<TileData, { kind: 'points' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const points = data.groups.flatMap((g) => g.points)
  const fx = formatLike(points.map((p) => p.x_text))
  const fy = formatLike(points.map((p) => p.y_text))
  const many = data.groups.length > 1
  const axis = (name: string, format: (v: number) => string) => ({ ...valueAxis(t, format), scale: true, name, nameTextStyle: { color: t.muted, fontSize: 11 } })
  return {
    ...base(t, animate),
    legend: many ? legend(t) : undefined,
    grid: grid(many ? 44 : 24, 0, 'all'),
    tooltip: {
      ...(base(t, animate).tooltip as object),
      trigger: 'item',
      formatter: (p: Params) => {
        const d = p.data as { name?: string; x_text: string; y_text: string }
        return (d.name || many ? head(d.name || p.seriesName) : '') + row(p.color, data.x_name, d.x_text) + row(p.color, data.y_name, d.y_text)
      },
    },
    xAxis: { ...axis(data.x_name, fx), nameLocation: 'middle', nameGap: 26, splitLine: { show: false }, axisLine: { show: true, lineStyle: { color: t.line } } },
    yAxis: { ...axis(data.y_name, fy), nameLocation: 'end', nameGap: 10, nameTextStyle: { color: t.muted, fontSize: 11, align: 'left', padding: [0, 0, 0, -4] } },
    series: data.groups.map((g, i) => ({
      type: 'scatter',
      name: g.name || data.y_name,
      symbol: SHAPES[i % SHAPES.length],
      symbolSize: 8,
      large: points.length > 2000,
      itemStyle: { opacity: 0.8, borderColor: t.surface, borderWidth: 0.75 },
      emphasis: { focus: 'series' },
      data: g.points.map((p) => ({ value: [p.x, p.y], name: p.label, x_text: p.x_text, y_text: p.y_text })),
    })),
  }
}

function heatmapOption(data: Extract<TileData, { kind: 'matrix' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const values = data.cells.map((c) => c[2]).filter((v): v is number => v !== null)
  const [min, max] = [Math.min(...values), Math.max(...values)]
  // Sequential: one hue, light to dark (the skill's palette type for low-to-high values).
  const hue = t.palette[0]
  const ramp = t.scale ?? [mix(t.surface, hue, 0.08), mix(t.surface, hue, 0.55), hue, mix(hue, '#000', 0.35)]
  const shade = (v: number) => {
    const p = max === min ? 1 : (v - min) / (max - min)
    const i = Math.min(ramp.length - 2, Math.floor(p * (ramp.length - 1)))
    return mix(ramp[i], ramp[i + 1], p * (ramp.length - 1) - i)
  }
  // Values written in the cells when they fit, so the color is not the only cue; otherwise a scale.
  const labels = data.x.length <= 12 && data.y.length <= 16
  const format = formatLike(data.cells.map((c) => c[3]))
  return {
    ...base(t, animate),
    grid: grid(4, labels ? 0 : 30),
    tooltip: { ...(base(t, animate).tooltip as object), trigger: 'item', formatter: (p: Params) => head(`${data.y[(p.value as number[])[1]]} · ${data.x[(p.value as number[])[0]]}`) + row(p.color, 'Value', p.data.text as string) },
    xAxis: { ...categoryAxis(t, data.x), axisLine: { show: false }, splitArea: { show: false } },
    yAxis: { ...categoryAxis(t, data.y), inverse: true, axisLine: { show: false } },
    visualMap: { show: !labels, min, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 8, itemHeight: 160, inRange: { color: ramp }, textStyle: { color: t.muted, fontSize: 10 }, formatter: (v: number) => format(v) },
    series: [
      {
        type: 'heatmap',
        itemStyle: { borderColor: t.surface, borderWidth: 2 },
        label: { show: labels, fontSize: 11, formatter: (p: Params) => p.data.text as string },
        emphasis: { itemStyle: { borderColor: t.ink, borderWidth: 1 } },
        data: data.cells.filter((c) => c[2] !== null).map(([x, y, v, text]) => ({ value: [x, y, v], text, label: { color: onFill(shade(v!), t.ink) } })),
      },
    ],
  }
}

/**
 * Each top-level branch takes a palette color, kept by everything under it; labels in ink or white,
 * whichever reads. A group's frame — its header strip and the lines between its parts, which ECharts paints
 * in the group's border color — is a darker shade of the same color.
 */
function paint(nodes: TreeNode[], t: Ink, format: (v: number) => string) {
  const total = (n: TreeNode): number => n.value ?? (n.children ?? []).reduce((s, c) => s + total(c), 0)
  const walk = (n: TreeNode, color: string): Record<string, unknown> => {
    const frame = mix(color, '#000', 0.25)
    return {
      name: n.name,
      value: total(n),
      text: n.text ?? format(total(n)),
      itemStyle: n.children?.length ? { color, borderColor: frame } : { color },
      label: { color: onFill(color, t.ink) },
      upperLabel: { color: onFill(frame, t.ink) },
      children: n.children?.map((c) => walk(c, color)),
    }
  }
  return nodes.map((n, i) => walk(n, t.palette[i % t.palette.length]))
}
const depthOf = (nodes: TreeNode[]): number => (nodes.length ? 1 + Math.max(...nodes.map((n) => depthOf(n.children ?? []))) : 0)

function treemapOption(data: Extract<TileData, { kind: 'tree' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const format = formatLike(data.sample)
  const deep = depthOf(data.nodes) > 1
  const sum = data.nodes.reduce((s, n) => s + ((paint([n], t, format)[0].value as number) || 0), 0)
  return {
    ...base(t, animate),
    tooltip: {
      ...(base(t, animate).tooltip as object),
      trigger: 'item',
      formatter: (p: Params) => {
        const path = (p.treePathInfo ?? []).slice(1).map((x) => x.name)
        return head(path.join(' › ') || p.name) + row(p.color, 'Size', `${p.data.text as string} · ${percent.format((p.value as number) / sum)}`)
      },
    },
    series: [
      {
        type: 'treemap',
        name: 'All',
        data: paint(data.nodes, t, format),
        left: 0,
        right: 0,
        top: 0,
        bottom: deep ? 24 : 0,
        roam: false,
        nodeClick: deep ? 'zoomToNode' : false,
        breadcrumb: { show: deep, left: 0, bottom: 0, height: 18, itemStyle: { color: t.surface, borderColor: t.line, borderWidth: 1, shadowBlur: 0, textStyle: { color: t.ink, fontSize: 11, fontFamily: t.font } }, emphasis: { itemStyle: { color: t.grid } } },
        label: { show: true, position: 'insideTopLeft', padding: [6, 8], formatter: (p: Params) => `{n|${p.name}}\n{v|${p.data.text as string}}`, rich: { n: { fontSize: 12, fontWeight: 500, lineHeight: 16 }, v: { fontSize: 11, lineHeight: 15, opacity: 0.85 } }, overflow: 'truncate' },
        upperLabel: { show: deep, height: 20, fontSize: 11, fontWeight: 500, padding: [0, 6], formatter: '{b}' },
        itemStyle: { borderRadius: 0, borderColor: t.surface, borderWidth: 0, gapWidth: 2 },
        // levels[0] is the whole (no header of its own); the groups under it are headed by their names.
        levels: [{ upperLabel: { show: false }, itemStyle: { borderColor: t.surface, borderWidth: 0, gapWidth: 2 } }, { itemStyle: { borderWidth: 1, gapWidth: 1 } }],
      },
    ],
  }
}

function sunburstOption(data: Extract<TileData, { kind: 'tree' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const format = formatLike(data.sample)
  return {
    ...base(t, animate),
    tooltip: {
      ...(base(t, animate).tooltip as object),
      trigger: 'item',
      formatter: (p: Params) => head((p.treePathInfo ?? []).slice(1).map((x) => x.name).join(' › ') || p.name) + row(p.color, 'Size', p.data.text as string),
    },
    series: [
      {
        type: 'sunburst',
        data: paint(data.nodes, t, format),
        radius: ['16%', '94%'],
        nodeClick: 'rootToNode',
        sort: undefined,
        itemStyle: { borderColor: t.surface, borderWidth: 1.5, borderRadius: 0 },
        label: { rotate: 'radial', fontSize: 10.5, minAngle: 9, overflow: 'truncate' },
        emphasis: { focus: 'ancestor' },
      },
    ],
  }
}

function sankeyOption(data: Extract<TileData, { kind: 'flows' }>, t: Ink, animate: boolean): Option {
  const { head, row } = tip(t)
  const format = formatLike(data.links.map((l) => l.text))
  // Stages with no flow out sit in the last column (nodeAlign 'justify'); their names go on the left of their bars, inside the tile.
  const outgoing = new Set(data.links.map((l) => l.source))
  const flowOf = (n: string) => Math.max(data.links.filter((l) => l.source === n).reduce((s, l) => s + l.value, 0), data.links.filter((l) => l.target === n).reduce((s, l) => s + l.value, 0))
  return {
    ...base(t, animate),
    tooltip: {
      ...(base(t, animate).tooltip as object),
      trigger: 'item',
      formatter: (p: Params) => (p.dataType === 'edge' ? head(`${p.data.source as string} → ${p.data.target as string}`) + row(p.color, 'Flow', p.data.text as string) : head(p.name) + row(p.color, 'Total', format(flowOf(p.name)))),
    },
    series: [
      {
        type: 'sankey',
        left: 0,
        right: 0,
        top: 4,
        bottom: 4,
        nodeWidth: 10,
        nodeGap: 10,
        nodeAlign: 'justify',
        draggable: false,
        data: data.nodes.map((n, i) => ({ name: n, itemStyle: { color: t.palette[i % t.palette.length], borderWidth: 0 }, label: { position: outgoing.has(n) ? 'right' : 'left' } })),
        links: data.links,
        label: { color: t.ink, fontSize: 11, fontFamily: t.font },
        lineStyle: { color: 'gradient', opacity: 0.28, curveness: 0.5 },
        emphasis: { focus: 'adjacency', lineStyle: { opacity: 0.5 } },
      },
    ],
  }
}

/** A headline number's recent path: no axes, the last value marked. */
function sparkOption(values: Array<number | null>, t: Ink, animate: boolean): Option {
  const c = t.palette[0]
  const last = values.findLastIndex((v) => v !== null)
  return {
    animation: animate,
    grid: { left: 3, right: 6, top: 6, bottom: 3 },
    xAxis: { type: 'category', show: false, boundaryGap: false, data: values.map((_, i) => i) },
    yAxis: { type: 'value', show: false, scale: true },
    series: [
      {
        type: 'line',
        silent: true,
        connectNulls: true,
        symbol: 'none',
        lineStyle: { width: 1.75, color: c },
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: alpha(c, 0.2) }, { offset: 1, color: alpha(c, 0) }] } },
        data: values.map((v, i) => (i === last ? { value: v, symbol: 'circle', symbolSize: 6, itemStyle: { color: c, borderColor: t.surface, borderWidth: 1.5 } } : v)),
      },
    ],
  }
}

/** How many marks a tile draws, to pick the renderer. */
function marks(data: TileData) {
  if (data.kind === 'points') return data.groups.reduce((s, g) => s + g.points.length, 0)
  if (data.kind === 'matrix') return data.cells.length
  if (data.kind === 'chart') return data.categories.length * data.series.length
  return 0
}

function EChart({ option, animate, marks }: { option: Option; animate: boolean; marks: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  const latest = useRef(option)
  const drawn = useRef(false)
  const renderer = marks < 1000 ? 'svg' : 'canvas'
  // ECharts cannot lay a chart out in a box with no size; it is drawn once the tile has one.
  const draw = () => {
    const el = ref.current
    const c = chart.current
    if (!el || !c || !el.clientWidth || !el.clientHeight) return
    if (drawn.current) c.resize()
    else c.setOption(latest.current, { notMerge: true })
    drawn.current = true
  }
  useEffect(() => {
    const el = ref.current!
    chart.current = echarts.init(el, null, { renderer })
    drawn.current = false
    draw()
    // Follows the tile's size as people resize it; a screenshot (no animation) is drawn once, at its size.
    const observer = new ResizeObserver(draw)
    if (animate || !drawn.current) observer.observe(el)
    return () => {
      observer.disconnect()
      chart.current?.dispose()
      chart.current = null
    }
  }, [renderer, animate])
  useEffect(() => {
    latest.current = option
    if (drawn.current) chart.current?.setOption(option, { notMerge: true })
    else draw()
  }, [option])
  return <div ref={ref} className="h-full min-h-0 w-full" />
}

/** The chart for a tile, or a headline number's trend line. */
export function TileChart({ tile, data, animate, look, fontReady }: { tile: ResolvedTile; data: TileData; animate: boolean; look: DashboardLook; fontReady: number }) {
  const option = useMemo(() => {
    const t = readInk(look)
    if (data.kind === 'chart') return tile.kind === 'pie' ? pieOption(data, t, animate) : seriesOption(tile, data, t, animate)
    if (data.kind === 'bins') return histogramOption(data, t, animate)
    if (data.kind === 'boxes') return boxplotOption(data, t, animate)
    if (data.kind === 'points') return scatterOption(data, t, animate)
    if (data.kind === 'matrix') return heatmapOption(data, t, animate)
    if (data.kind === 'tree') return tile.kind === 'sunburst' ? sunburstOption(data, t, animate) : treemapOption(data, t, animate)
    if (data.kind === 'flows') return sankeyOption(data, t, animate)
    if (data.kind === 'number' && data.trend) return sparkOption(data.trend, t, animate)
    return null
    // fontReady: drawn again once the look's font has loaded, so labels are measured in it.
  }, [tile, data, animate, look, fontReady])
  if (!option) return null
  return <EChart option={option} animate={animate} marks={marks(data)} />
}
