// Scope core: the shared runtime every Scope module is written against (ported from Scope
// Lite's js/lib/core.js, rendering with React instead of a DOM morph).
//
// - Pages and components are plain functions that return JSX. The whole app is drawn by one
//   React root (components/ScopeRoot.tsx) that calls S.App() on every render.
// - Any change (S.dispatch, S.set, S.render) schedules one React render on the next frame.
// - Events are delegated: markup says data-click="name" and S.on registers the handler.
//   Handlers get (element, nativeEvent) and read values from element.dataset.
// - S.ui(key, init) is page-local UI state; keys starting with "p:" reset on navigation.
// - Modals and drawers go through S.overlay(jsx); they render in one layer at the end of the
//   app so no card or scroll container clips them.
'use client'
import { Children, Fragment, cloneElement, isValidElement, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

export const S: any = {}
S.pages = {}

// ---------- Markup helpers ----------
// Class list from strings and falsy values: S.cls('btn', active && 'on')
const cls = (...xs: any[]) => xs.filter(Boolean).join(' ')
// Attribute value as Scope Lite drew it: null/undefined/false → '', arrays joined.
export const V = (v: any): string => (v == null || v === false ? '' : Array.isArray(v) ? v.map(V).join('') : String(v))
const UNITLESS = new Set(['opacity', 'flex', 'flexGrow', 'flexShrink', 'zIndex', 'fontWeight', 'lineHeight', 'order'])
// CSS text → React style object (for styles built at run time).
export function sx(css: string): Record<string, string> {
  const o: Record<string, string> = {}
  for (const d of String(css || '').split(';')) {
    const k = d.indexOf(':')
    if (k < 0) continue
    const prop = d.slice(0, k).trim()
    const v = d.slice(k + 1).trim()
    if (!prop || v === '') continue
    const key = prop.startsWith('--') ? prop : prop.replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    o[key] = v
  }
  return o
}
// Keys a list's items by position (React needs a key on each; Scope Lite matched by position too).
export function K(list: any): any {
  if (!Array.isArray(list)) return list
  return list.map((x, i) => (isValidElement(x) && x.key == null ? cloneElement(x, { key: i }) : Array.isArray(x) ? <Fragment key={i}>{K(x)}</Fragment> : x))
}
// Inline style text from an object. Numbers get px, except unitless properties.
const style = (o: Record<string, any>) => Object.entries(o)
  .filter(([, v]) => v != null && v !== false && v !== '')
  .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}:${typeof v === 'number' && !UNITLESS.has(k) ? v + 'px' : v}`)
  .join(';')

const RENAME: Record<string, string> = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', minlength: 'minLength',
  colspan: 'colSpan', rowspan: 'rowSpan', autocomplete: 'autoComplete', spellcheck: 'spellCheck', contenteditable: 'contentEditable',
  autofocus: 'autoFocus', novalidate: 'noValidate', inputmode: 'inputMode', enterkeyhint: 'enterKeyHint',
}
const propName = (n: string) => RENAME[n] || (/^(data|aria)-/.test(n) || !n.includes('-') ? n : n.replace(/-([a-z])/g, (_, c) => c.toUpperCase()))
// Attributes object: true → present, null/false → left out (Scope Lite's attrs()).
const ATTRS = Symbol('attrs')
const attrs = (o: Record<string, any>) => ({ [ATTRS]: true, ...o })
// Spread for a tag: attrs({...}) objects, or an attribute string such as "selected".
export function P(a: any): Record<string, any> {
  if (a == null || a === false || a === '') return {}
  const out: Record<string, any> = {}
  const put = (k: string, v: any) => {
    if (v == null || v === false) return
    const n = propName(k)
    if (n === 'style') out.style = typeof v === 'string' ? sx(v) : v
    else out[n] = v === true && /^(data|aria)-/.test(k) ? '' : v
  }
  if (typeof a === 'string') {
    for (const m of a.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) put(m[1], m[2] == null ? true : m[2])
    return out
  }
  for (const k of Object.keys(a)) put(k, a[k])
  return out
}
// JSON for a data attribute, read back with S.arg(el)
const json = (v: any) => JSON.stringify(v)
const arg = (el: HTMLElement) => { try { return JSON.parse(el.dataset.arg || 'null') } catch { return null } }
// Trusted markup (only used for strings Scope builds itself).
const raw = (s: any) => (s == null || s === '' ? null : <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: String(s) }} />)
const esc = (v: any) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c])

// ---------- Form controls ----------
// Inputs keep their own value while you type (like Scope Lite's morph): the rendered value is
// written to the element only when it changes between renders.
function useSync(value: any, checked: any) {
  const ref = useRef<any>(null)
  const last = useRef<any>(undefined)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (value !== undefined) {
      const v = V(value)
      if (last.current !== v) { last.current = v; if (el.value !== v) el.value = v }
    }
    if (checked !== undefined) el.checked = !!checked
  })
  return ref
}
export function Input({ value, checked, ...rest }: any) {
  const ref = useSync(rest.type === 'file' ? undefined : value, checked)
  return <input ref={ref} defaultValue={rest.type === 'file' || value === undefined ? undefined : V(value)} defaultChecked={checked === undefined ? undefined : !!checked} {...rest} />
}
export function TextArea({ value, ...rest }: any) {
  const ref = useSync(value, undefined)
  return <textarea ref={ref} defaultValue={value === undefined ? undefined : V(value)} {...rest} />
}
// <select>: the option marked `selected` is the value, else the first option.
export function Select({ children, value, ...rest }: any) {
  let picked: string | undefined
  let first: string | undefined
  const walk = (nodes: ReactNode): ReactNode => Children.map(nodes, (c: any) => {
    if (!isValidElement(c)) return c
    const el: any = c
    if (el.type === Fragment || el.type === 'optgroup') return cloneElement(el, {}, walk(el.props.children))
    if (el.type === 'option') {
      const v = el.props.value !== undefined ? V(el.props.value) : textOf(el.props.children)
      if (first === undefined) first = v
      if (el.props.selected && picked === undefined) picked = v
      if ('selected' in el.props) { const { selected, ...p } = el.props; return <option {...p} key={el.key ?? undefined} /> }
    }
    return el
  })
  const kids = walk(children)
  const v = value !== undefined ? V(value) : picked !== undefined ? picked : first
  const ref = useSync(v, undefined)
  return <select ref={ref} defaultValue={v} {...rest}>{kids}</select>
}
const textOf = (n: any): string => (n == null || n === false ? '' : Array.isArray(n) ? n.map(textOf).join('') : typeof n === 'object' ? textOf(n.props?.children) : String(n))

// ---------- Local UI state ----------
const uiStore: Record<string, any> = {}
function ui(key: string, init: any = {}) {
  if (!uiStore[key]) uiStore[key] = typeof init === 'function' ? init() : { ...init }
  return uiStore[key]
}
const set = (obj: any, patch: any) => { Object.assign(obj, typeof patch === 'function' ? patch(obj) : patch); render() }
const resetUi = (prefix: string) => { for (const k of Object.keys(uiStore)) if (k.startsWith(prefix)) delete uiStore[k] }

// ---------- Events ----------
const handlers: Record<string, (el: any, ev: any) => any> = {}
function on(name: any, fn?: any) {
  if (typeof name === 'object') { for (const k in name) handlers[k] = name[k]; return }
  handlers[name] = fn
}
const call = (name: string, el: any, ev: any) => {
  const fn = handlers[name]
  if (!fn) { console.warn('[scope] no handler for', name); return }
  return fn(el, ev)
}
let wired = false
function wireEvents() {
  if (wired || typeof document === 'undefined') return
  wired = true
  // Bubbling events look up the closest element carrying data-<type>.
  const BUBBLING = ['click', 'dblclick', 'input', 'change', 'submit', 'keydown', 'mousemove', 'mousedown', 'pointerdown', 'dragstart', 'dragover', 'dragleave', 'drop', 'dragend', 'focusin']
  BUBBLING.forEach((type) => document.addEventListener(type, (ev: any) => {
    const el = ev.target.closest && ev.target.closest(`[data-${type}]`)
    if (!el) return
    if (type === 'submit') ev.preventDefault()
    call(el.dataset[type], el, ev)
  }))
  // mouseleave doesn't bubble, so listen in the capture phase on the element itself.
  document.addEventListener('mouseleave', (ev: any) => {
    const el = ev.target
    if (el.dataset && el.dataset.mouseleave) call(el.dataset.mouseleave, el, ev)
  }, true)
  document.addEventListener('mousedown', (ev: any) => {
    if (S.pop && !(ev.target.closest && ev.target.closest(`[data-pop-anchor="${S.pop}"]`))) closePop()
  })
  // Escape closes the open popover, else the top-most overlay that has data-esc.
  document.addEventListener('keydown', (ev: any) => {
    if (ev.key !== 'Escape') return
    if (S.pop) { closePop(); return }
    const all = document.querySelectorAll('[data-esc]')
    const top = all[all.length - 1] as HTMLElement | undefined
    if (top) call(top.dataset.esc!, top, ev)
  })
}

// Popovers: one open at a time, closed by clicking outside its anchor or Escape.
S.pop = null
const togglePop = (name: string) => { S.pop = S.pop === name ? null : name; render() }
const closePop = () => { if (S.pop) { S.pop = null; render() } }

// ---------- Overlays ----------
let overlays: ReactNode[] = []
const overlay = (markup: ReactNode) => { overlays.push(markup); return null }
const takeOverlays = () => { const o = overlays; overlays = []; return o.map((x, i) => <Fragment key={i}>{x}</Fragment>) }
const resetOverlays = () => { overlays = [] }

// ---------- Measured widths (for SVG charts) ----------
// Markup: <div data-w="chartId">; read: S.width('chartId', 600).
const widths: Record<string, number> = {}
const width = (key: string, fallback = 600) => widths[key] || fallback
let ro: ResizeObserver | null = null
const observed = new WeakSet<Element>()

// ---------- Render loop ----------
let queued = false
let version = 0
const subs = new Set<() => void>()
function render() {
  if (queued || typeof window === 'undefined') return
  queued = true
  requestAnimationFrame(flush)
}
function flush() {
  queued = false
  version++
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => { subs.add(f); wireEvents(); return () => { subs.delete(f) } }
const getVersion = () => version

// Runs after React has committed a render (called by ScopeRoot).
const afterHooks: (() => void)[] = []
const after = (fn: () => void) => afterHooks.push(fn)
function afterRender(rootEl: HTMLElement) {
  if (typeof ResizeObserver !== 'undefined' && !ro) {
    ro = new ResizeObserver((entries) => {
      let changed = false
      for (const e of entries) {
        const k = (e.target as HTMLElement).dataset.w
        const w = Math.round(e.contentRect.width)
        if (k && w && widths[k] !== w) { widths[k] = w; changed = true }
      }
      if (changed) render()
    })
  }
  if (ro) rootEl.querySelectorAll<HTMLElement>('[data-w]').forEach((el) => {
    if (observed.has(el)) return
    observed.add(el)
    ro!.observe(el)
    const w = Math.round(el.getBoundingClientRect().width)
    if (w && widths[el.dataset.w!] !== w) { widths[el.dataset.w!] = w; render() }
  })
  // data-autofocus focuses an element once, the first time it appears.
  const af: any = rootEl.querySelector('[data-autofocus]')
  if (af && !af._af) { af._af = true; af.focus(); if (af.select && af.dataset.autofocus === 'select') af.select() }
  afterHooks.forEach((fn) => fn())
}

// ---------- Small helpers ----------
const storage = {
  get(k: string, d: any = null) { try { const v = localStorage.getItem(k); return v == null ? d : v } catch { return d } },
  set(k: string, v: any) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* storage blocked */ } },
}
let seq = 0
const uid = (p = 'id') => `${p}${Date.now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`

Object.assign(S, {
  raw, esc, cls, style, attrs, json, arg,
  ui, set, resetUi, on, call, togglePop, closePop,
  overlay, takeOverlays, resetOverlays, width, render, flush, after, afterRender, storage, uid,
  subscribe, getVersion,
  isRaw: (v: any) => isValidElement(v),
})
