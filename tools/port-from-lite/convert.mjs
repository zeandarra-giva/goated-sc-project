// Converts a Scope Lite file (plain JS, S.html`` templates) into a TSX module that renders
// with React. Usage: node convert.mjs <in.js> <out.tsx>
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../../package.json', import.meta.url))
const ts = require('typescript')

const [, , inFile, outFile] = process.argv
const src = fs.readFileSync(inFile, 'utf8')
const sf = ts.createSourceFile(inFile, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS)

const isHtml = (n) => ts.isTaggedTemplateExpression(n) && /^(S\.)?html$/.test(n.tag.getText(sf))

// React needs a key on every item of a list. For html`` returned from a .map() callback,
// key it by the callback's index (adding an index parameter when the callback has none).
const keyOf = new Map() // html node -> key expression
const addParam = new Map() // callback -> text to insert
const keyedFns = new Set() // callbacks whose returned markup gets a key
function findLists(n) {
  const isFn = (x) => x && (ts.isArrowFunction(x) || ts.isFunctionExpression(x))
  const listFn = ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)
    ? (n.expression.name.text === 'map' && isFn(n.arguments[0]) ? n.arguments[0]
      : n.expression.getText(sf) === 'Array.from' && isFn(n.arguments[1]) ? n.arguments[1] : null) : null
  if (listFn) {
    const fn = listFn
    const rets = []
    const collect = (e) => {
      if (!e) return
      if (ts.isParenthesizedExpression(e)) return collect(e.expression)
      if (isHtml(e)) return rets.push(e)
      if (ts.isConditionalExpression(e)) { collect(e.whenTrue); collect(e.whenFalse); return }
      if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || e.operatorToken.kind === ts.SyntaxKind.BarBarToken)) { collect(e.right); return }
    }
    if (ts.isBlock(fn.body)) {
      const walk = (st) => { if (ts.isReturnStatement(st)) collect(st.expression); else if (!ts.isFunctionLike(st)) ts.forEachChild(st, walk) }
      fn.body.statements.forEach(walk)
    } else collect(fn.body)
    if (rets.length) {
      let k
      if (fn.parameters.length >= 2 && ts.isIdentifier(fn.parameters[1].name)) k = fn.parameters[1].name.text
      else { k = '_i'; addParam.set(fn, true) }
      rets.forEach((r) => keyOf.set(r, k))
      keyedFns.add(fn)
    }
  }
  ts.forEachChild(n, findLists)
}
findLists(sf)

// Rewrite a node's source text, replacing every html`` inside it (outermost first; each
// conversion recurses into its own expressions) and adding index parameters to list callbacks.
function emit(node) {
  if (isHtml(node)) return toJsx(node)
  const start = node.getStart(sf)
  const reps = []
  const visit = (n) => {
    if (isHtml(n)) { reps.push({ s: n.getStart(sf), e: n.end, t: () => toJsx(n) }); return }
    // Loose types for untyped JS: parameters are optional `any`; `{}` and `[]` start as `any`.
    if (ts.isParameter(n) && !n.type && !n.dotDotDotToken && ts.isFunctionLike(n.parent) && !(n.parent.parent && ts.isCallExpression(n.parent.parent) && n.parent.parent.arguments.includes(n.parent))
        && src.slice(n.parent.getStart(sf), n.getStart(sf)).includes('(')) {
      const nameEnd = n.name.end
      const pattern = !ts.isIdentifier(n.name)
      const ps = n.parent.parameters
      const laterRequired = ps.slice(ps.indexOf(n) + 1).some((q) => !ts.isIdentifier(q.name) && !q.initializer)
      reps.push({ s: nameEnd, e: nameEnd, t: () => (n.initializer || pattern || laterRequired ? ': any' : '?: any') })
    }
    if (ts.isVariableDeclaration(n) && n.initializer && ((ts.isObjectLiteralExpression(n.initializer) && (n.initializer.properties.length === 0 || (n.parent.flags & ts.NodeFlags.Let))) || (ts.isArrayLiteralExpression(n.initializer) && n.initializer.elements.length === 0)) && !n.type) {
      reps.push({ s: n.name.end, e: n.name.end, t: () => ': any' })
    }
    // Object.values/entries of untyped data give any, not unknown.
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === 'Object' && ['values', 'entries'].includes(n.expression.name.text) && !n.typeArguments) {
      reps.push({ s: n.expression.end, e: n.expression.end, t: () => '<any>' })
    }
    // reduce(fn, {}) / reduce(fn, []) / new Set() / new Map() accumulate any.
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'reduce' && n.arguments[1] && (ts.isObjectLiteralExpression(n.arguments[1]) || ts.isArrayLiteralExpression(n.arguments[1]))) {
      reps.push({ s: n.arguments[1].end, e: n.arguments[1].end, t: () => ' as any' })
    }
    if (addParam.has(n)) {
      if (n.parameters.length === 0) {
        const open = src.indexOf('(', n.getStart(sf))
        reps.push({ s: open + 1, e: open + 1, t: () => '_x, _i' })
      } else {
        const p = n.parameters[n.parameters.length - 1]
        const hasParen = src.slice(n.getStart(sf), n.parameters[0].getStart(sf)).includes('(')
        if (hasParen) reps.push({ s: p.end, e: p.end, t: () => ', _i' })
        else reps.push({ s: n.parameters[0].getStart(sf), e: p.end, t: () => `(${src.slice(n.parameters[0].getStart(sf), p.end)}, _i)` })
      }
    }
    ts.forEachChild(n, visit)
  }
  ts.forEachChild(node, visit)
  reps.sort((a, b) => a.s - b.s)
  let out = '', pos = start
  for (const r of reps) { out += src.slice(pos, r.s) + r.t(); pos = r.e }
  return out + src.slice(pos, node.end)
}

// A list built without inline markup (list.map(row), arrays of helper calls): key its items by position.
const LISTY = new Set(['map', 'flatMap', 'filter', 'slice', 'concat', 'reverse', 'sort'])
function needsKeys(e) {
  while (ts.isParenthesizedExpression(e)) e = e.expression
  if (ts.isArrayLiteralExpression(e)) return e.elements.length > 1
  if (!ts.isCallExpression(e) || !ts.isPropertyAccessExpression(e.expression) || !LISTY.has(e.expression.name.text)) return false
  const fn = e.arguments[0]
  if (e.expression.name.text === 'map' && fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) {
    if (keyedFns.has(fn)) return false
  }
  return true
}
const MARK = (i) => `${i}`
const MARK_RE = /(\d+)/g

function toJsx(node) {
  const t = node.template
  let s, exprs = []
  if (ts.isNoSubstitutionTemplateLiteral(t)) s = t.text
  else {
    s = t.head.text
    t.templateSpans.forEach((sp, i) => { const e = emit(sp.expression); exprs.push(needsKeys(sp.expression) ? `K(${e})` : e); s += MARK(i) + sp.literal.text })
  }
  const tree = parse(s)
  return render(tree, exprs, keyOf.get(node))
}

// ---------- HTML parsing ----------
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'col', 'source', 'wbr', 'area', 'path', 'circle', 'line', 'rect', 'stop', 'polyline', 'polygon', 'ellipse', 'use'])
function parse(s) {
  const root = { tag: '#root', attrs: [], children: [] }
  const stack = [root]
  let i = 0
  const top = () => stack[stack.length - 1]
  const pushText = (txt) => { if (txt) top().children.push({ text: txt }) }
  while (i < s.length) {
    const lt = s.indexOf('<', i)
    if (lt < 0) { pushText(s.slice(i)); break }
    const nx = s[lt + 1]
    if (!(nx && (/[a-zA-Z/!]/.test(nx)))) { pushText(s.slice(i, lt + 1)); i = lt + 1; continue }
    pushText(s.slice(i, lt))
    if (s.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt); i = e < 0 ? s.length : e + 3; continue }
    if (nx === '/') {
      const e = s.indexOf('>', lt)
      const name = s.slice(lt + 2, e).trim().toLowerCase()
      // pop to the matching tag
      for (let k = stack.length - 1; k > 0; k--) if (stack[k].tag.toLowerCase() === name) { stack.length = k; break }
      i = e + 1
      continue
    }
    // open tag
    let j = lt + 1
    let name = ''
    while (j < s.length && /[a-zA-Z0-9-]/.test(s[j])) name += s[j++]
    if (!name) throw new Error('Tag name expected at ' + JSON.stringify(s.slice(lt, lt + 40)))
    const el = { tag: name, attrs: [], children: [] }
    let selfClose = false
    for (;;) {
      while (/\s/.test(s[j])) j++
      if (s[j] === '>') { j++; break }
      if (s[j] === '/' && s[j + 1] === '>') { j += 2; selfClose = true; break }
      if (s[j] === '') { const e = s.indexOf('', j); el.attrs.push({ spread: +s.slice(j + 1, e) }); j = e + 1; continue }
      let an = ''
      while (j < s.length && !/[\s=>]/.test(s[j]) && !(s[j] === '/' && s[j + 1] === '>')) an += s[j++]
      if (!an) throw new Error('Attribute expected at ' + JSON.stringify(s.slice(j, j + 40)) + ' in ' + inFile)
      let val = null
      if (s[j] === '=') {
        j++
        if (s[j] === '"' || s[j] === "'") { const q = s[j]; const e = s.indexOf(q, j + 1); val = s.slice(j + 1, e); j = e + 1 }
        else { let v = ''; while (j < s.length && !/[\s>]/.test(s[j])) v += s[j++]; val = v }
      }
      el.attrs.push({ name: an, val })
    }
    top().children.push(el)
    if (!selfClose && !VOID.has(name.toLowerCase())) stack.push(el)
    i = j
  }
  return root
}

// ---------- JSX output ----------
const RENAME = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', minlength: 'minLength',
  colspan: 'colSpan', rowspan: 'rowSpan', autocomplete: 'autoComplete', spellcheck: 'spellCheck', contenteditable: 'contentEditable',
  autofocus: 'autoFocus', novalidate: 'noValidate', enterkeyhint: 'enterKeyHint', inputmode: 'inputMode', datetime: 'dateTime',
  viewbox: 'viewBox', 'xlink:href': 'xlinkHref', accesskey: 'accessKey', srcset: 'srcSet', crossorigin: 'crossOrigin',
}
const attrName = (n) => {
  if (RENAME[n]) return RENAME[n]
  if (/^(data|aria)-/.test(n)) return n
  if (n.includes('-')) return n.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
  return n
}
const WRAP = { input: 'Input', textarea: 'TextArea', select: 'Select' }
const NO_WS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'select', 'svg', 'g', 'defs', 'ul', 'ol', 'optgroup', 'datalist'])

const escText = (t) => t.replace(/[{}<>]/g, (c) => ({ '{': '&#123;', '}': '&#125;', '<': '&lt;', '>': '&gt;' })[c])
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ', '&middot;': '·', '&times;': '×', '&rarr;': '→', '&larr;': '←', '&hellip;': '…', '&mdash;': '—', '&ndash;': '–' }
const decode = (t) => t.replace(/&[a-z#0-9]+;/g, (e) => ENT[e] ?? e)
const tplEsc = (t) => t.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')

// Static CSS text → object literal source
function styleObj(css) {
  const parts = css.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const k = d.indexOf(':')
    let prop = d.slice(0, k).trim(), v = decode(d.slice(k + 1).trim())
    const key = prop.startsWith('--') ? JSON.stringify(prop) : /^-/.test(prop) ? prop.slice(1).replace(/-([a-z])/g, (_, c) => c.toUpperCase()).replace(/^./, (c) => c.toUpperCase()) : prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    return `${key}: ${JSON.stringify(v)}`
  })
  return `{{ ${parts.join(', ')} }}`
}

function attrJsx(a, exprs, tag) {
  if (a.jsx) return a.jsx
  if (a.spread != null) return `{...P(${exprs[a.spread]})}`
  const name = a.name.toLowerCase().startsWith('data-') || a.name.toLowerCase().startsWith('aria-') ? a.name : a.name
  let n = attrName(name.includes(':') ? name : name.toLowerCase() === 'viewbox' ? 'viewbox' : name)
  if (WRAP[tag] && n === 'value') n = 'value'
  if (a.val == null) return n
  const marks = [...a.val.matchAll(MARK_RE)]
  if (n === 'style') {
    if (!marks.length) return `style=${styleObj(a.val)}`
    return `style={sx(\`${a.val.split(MARK_RE).map((p, i) => (i % 2 ? `\${V(${exprs[+p]})}` : tplEsc(decode(p)))).join('')}\`)}`
  }
  if (!marks.length) {
    const v = a.val
    if (!v.includes('"')) return `${n}="${v}"`
    return `${n}={${JSON.stringify(decode(v))}}`
  }
  if (marks.length === 1 && marks[0][0] === a.val) {
    const ex = exprs[+marks[0][1]]
    // aria-pressed="${String(on)}": React writes booleans on aria-* as "true"/"false"
    const m = /^aria-/.test(n) && /^String\(([\s\S]*)\)$/.exec(ex)
    return `${n}={${m ? m[1] : ex}}`
  }
  return `${n}={\`${a.val.split(MARK_RE).map((p, i) => (i % 2 ? `\${V(${exprs[+p]})}` : tplEsc(decode(p)))).join('')}\`}`
}

function render(root, exprs, key) {
  const kids = trimRoot(root.children)
  const single = kids.length === 1 && kids[0].tag
  if (single && key && !kids[0].attrs.some((a) => a.name === 'data-key')) kids[0].attrs.unshift({ jsx: `key={${key}}` })
  const out = children(kids, exprs, '#root')
  if (single) return out
  if (key) return `<Fragment key={${key}}>${out}</Fragment>`
  return `<>${out}</>`
}
function trimRoot(list) {
  const l = [...list]
  while (l.length && l[0].text != null && !l[0].text.trim()) l.shift()
  while (l.length && l[l.length - 1].text != null && !l[l.length - 1].text.trim()) l.pop()
  if (l.length && l[0].text != null) l[0] = { text: l[0].text.replace(/^\s*\n\s*/, '') }
  if (l.length && l[l.length - 1].text != null) l[l.length - 1] = { text: l[l.length - 1].text.replace(/\s*\n\s*$/, '') }
  return l
}

// Children: text with expression marks, elements.
function children(list, exprs, parentTag) {
  // Flatten into atoms: {el}, {txt}, {expr}
  const atoms = []
  for (const c of list) {
    if (c.tag) { atoms.push({ el: c }); continue }
    c.text.split(MARK_RE).forEach((p, i) => { if (i % 2) atoms.push({ expr: +p }); else if (p) atoms.push({ txt: p }) })
  }
  let out = ''
  atoms.forEach((a, i) => {
    if (a.el) { out += element(a.el, exprs); return }
    if (a.expr != null) { out += `{${exprs[a.expr]}}`; return }
    // text: split into whitespace-with-newline runs and the rest
    const segs = a.txt.split(/(\s*\n\s*)/)
    segs.forEach((seg, k) => {
      if (k % 2 === 0) { if (seg) out += escText(seg); return }
      // a whitespace run containing a newline
      const prev = k > 0 && segs[k - 1] ? 'txt' : kind(atoms[i - 1])
      const next = k < segs.length - 1 && segs[k + 1] ? 'txt' : kind(atoms[i + 1])
      const keep = prev !== 'none' && next !== 'none' && (prev === 'txt' || next === 'txt') && !NO_WS.has(parentTag)
      out += keep ? `{' '}${seg.replace(/^[^\n]*/, '')}` : seg
    })
  })
  return out
}
const kind = (a) => (!a ? 'none' : a.el ? 'el' : a.expr != null ? 'expr' : 'txt')

function element(el, exprs) {
  const tag0 = el.tag
  const low = tag0.toLowerCase()
  const tag = WRAP[low] || tag0
  const attrs = el.attrs.map((a) => attrJsx(a, exprs, low))
  // React key from data-key
  const dk = el.attrs.find((a) => a.name === 'data-key' && a.val != null)
  if (dk) {
    const m = [...dk.val.matchAll(MARK_RE)]
    attrs.unshift(m.length === 1 && m[0][0] === dk.val ? `key={${exprs[+m[0][1]]}}` : m.length ? `key={\`${dk.val.split(MARK_RE).map((p, i) => (i % 2 ? `\${V(${exprs[+p]})}` : tplEsc(p))).join('')}\`}` : `key="${dk.val}"`)
  }
  if (low === 'textarea') {
    // content → value
    const parts = []
    for (const c of el.children) if (c.text != null) c.text.split(MARK_RE).forEach((p, i) => { if (i % 2) parts.push(`V(${exprs[+p]})`); else if (p) parts.push(JSON.stringify(decode(p))) })
    if (parts.length) attrs.push(`value={${parts.join(' + ')}}`)
    return `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''} />`
  }
  const inner = children(el.children, exprs, low)
  const a = attrs.length ? ' ' + attrs.join(' ') : ''
  if (!el.children.length) return `<${tag}${a} />`
  return `<${tag}${a}>${inner}</${tag}>`
}

// ---------- module wrapper ----------
let body = emit(sf).replace(/^﻿/, '')
// relative API calls must be absolute under Next.js routes
body = body.replace(/fetch\('api\//g, "fetch('/api/")
const header = `// Ported from Scope Lite (${inFile.replace(/^.*?\/js\//, 'js/')}). Renders with React through lib/scope/core.\n/* eslint-disable */\nimport { Fragment } from 'react'\nimport { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'\n\n`
fs.writeFileSync(outFile, header + body)
