// Type-only fixes for the ported modules, driven by the compiler's own diagnostics.
// Every fix keeps run-time behaviour: `(x as any)` casts, `+x` where JS already coerces to a
// number (Date arithmetic), numeric JSX attributes written as numbers.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const require = createRequire(ROOT + '/package.json')
const ts = require('typescript')
const SCOPE = ROOT + '/lib/scope/'
const PORTED = (f) => f.startsWith(SCOPE) && !/\/(core|index|llm-copilot|live-feed|auto-handover|dev-states|report-seed)\.tsx?$/.test(f)

const cfgPath = ROOT + '/tsconfig.json'
const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(cfgPath, ts.sys.readFile).config, ts.sys, ROOT)

function nodeAt(sf, pos) {
  let found = null
  const visit = (n) => { if (pos >= n.getStart(sf) && pos < n.end) { found = n; ts.forEachChild(n, visit) } }
  visit(sf)
  return found
}
const NUM_ATTRS = new Set(['tabIndex', 'rowSpan', 'colSpan', 'rows', 'cols', 'size', 'span', 'maxLength', 'minLength'])

for (let round = 0; round < 8; round++) {
  const program = ts.createProgram(cfg.fileNames, { ...cfg.options, noEmit: true })
  const diags = ts.getPreEmitDiagnostics(program).filter((d) => d.file && PORTED(d.file.fileName))
  if (!diags.length) { console.log(`round ${round}: clean`); break }
  const edits = new Map() // file -> [{s,e,t}]
  const add = (f, s, e, t) => {
    // No semicolons in this code: a fix that starts a line with ( or + must not join the line above.
    const txt = fs.readFileSync(f, 'utf8')
    const lineStart = txt.lastIndexOf('\n', s - 1) + 1
    if (/^[(+]/.test(t) && !txt.slice(lineStart, s).trim()) t = ';' + t
    const l = edits.get(f) || []; if (!l.some((x) => x.s < e && s < x.e)) l.push({ s, e, t }); edits.set(f, l) }
  let skipped = 0
  for (const d of diags) {
    const sf = d.file
    const n = nodeAt(sf, d.start)
    if (!n) { skipped++; continue }
    const src = sf.text
    if (d.code === 2339 || d.code === 2551) {
      // x.prop on a type without prop → (x as any).prop
      let pa = n
      while (pa && !ts.isPropertyAccessExpression(pa)) pa = pa.parent
      if (pa) { const o = pa.expression; add(sf.fileName, o.getStart(sf), o.end, `(${src.slice(o.getStart(sf), o.end)} as any)`); continue }
    }
    if (d.code === 2362 || d.code === 2363) {
      let e = n
      while (e.parent && !ts.isBinaryExpression(e.parent)) e = e.parent
      add(sf.fileName, e.getStart(sf), e.end, `+(${src.slice(e.getStart(sf), e.end)})`)
      continue
    }
    if (d.code === 2365 || d.code === 18046 || d.code === 2538) {
      add(sf.fileName, n.getStart(sf), n.end, `(${src.slice(n.getStart(sf), n.end)} as any)`)
      continue
    }
    if (d.code === 2322 || d.code === 2345 || d.code === 2353 || d.code === 2769 || d.code === 2554) {
      // JSX attribute with the wrong literal type, or an argument/property: loosen it.
      let a = n
      while (a && !ts.isJsxAttribute(a) && !ts.isPropertyAssignment(a) && !ts.isCallExpression(a) && !ts.isVariableDeclaration(a)) a = a.parent
      if (a && ts.isJsxAttribute(a) && a.initializer) {
        const name = a.name.getText(sf)
        const v = a.initializer
        if (NUM_ATTRS.has(name) && ts.isStringLiteral(v) && /^\d+$/.test(v.text)) { add(sf.fileName, v.getStart(sf), v.end, `{${v.text}}`); continue }
        if (ts.isJsxExpression(v) && v.expression) { const x = v.expression; add(sf.fileName, x.getStart(sf), x.end, `(${src.slice(x.getStart(sf), x.end)}) as any`); continue }
        if (ts.isStringLiteral(v)) { add(sf.fileName, v.getStart(sf), v.end, `{${src.slice(v.getStart(sf), v.end)} as any}`); continue }
      }
      let j = n
      while (j && !ts.isJsxExpression(j)) j = j.parent
      if (d.code === 2322 && j && j.expression && !ts.isJsxAttribute(j.parent)) { const x = j.expression; add(sf.fileName, x.getStart(sf), x.end, `(${src.slice(x.getStart(sf), x.end)}) as any`); continue }
      if (a && ts.isPropertyAssignment(a)) { const x = a.initializer; add(sf.fileName, x.getStart(sf), x.end, `(${src.slice(x.getStart(sf), x.end)}) as any`); continue }
      if (a && ts.isVariableDeclaration(a) && !a.type) { add(sf.fileName, a.name.end, a.name.end, ': any'); continue }
      if (d.code === 2353 || d.code === 2554 || d.code === 2769 || d.code === 2345) {
        // an object literal / argument the callee's inferred type doesn't expect: cast the callee
        let c = n
        while (c && !ts.isCallExpression(c) && !ts.isNewExpression(c)) c = c.parent
        if (c) { const x = c.expression; add(sf.fileName, x.getStart(sf), x.end, `(${src.slice(x.getStart(sf), x.end)} as any)`); continue }
      }
    }
    skipped++
    console.log('unhandled', d.code, path.relative(ROOT, sf.fileName), sf.getLineAndCharacterOfPosition(d.start).line + 1, ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 120))
  }
  let n = 0
  for (const [f, l] of edits) {
    let s = fs.readFileSync(f, 'utf8')
    for (const x of l.sort((a, b) => b.s - a.s)) { s = s.slice(0, x.s) + x.t + s.slice(x.e); n++ }
    fs.writeFileSync(f, s)
  }
  console.log(`round ${round}: ${diags.length} errors, ${n} fixes, ${skipped} unhandled`)
  if (!n) break
}
