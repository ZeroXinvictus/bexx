// Static audit: for every `const X = require('./y')` binding in lib/cjs,
// check that each `X.Name` member access (and destructured name) exists in
// the real exports of the required module. Reports dangling references.
const fs = require('fs')
const path = require('path')
const acorn = require('acorn')
const walk = require('acorn-walk')

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'lib', 'cjs'))
const files = []
;(function collect(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) collect(p)
    else if (e.name.endsWith('.js') && !p.includes('WAProto') && !p.includes('worker-modules')) files.push(p)
  }
})(ROOT)

const exportCache = new Map()
function loadExports(p) {
  if (exportCache.has(p)) return exportCache.get(p)
  let r = null
  try { r = require(p) } catch (e) { r = { __loadError: e.message } }
  exportCache.set(p, r)
  return r
}

const issues = []
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8')
  let ast
  try {
    ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true, locations: true })
  } catch (e) {
    issues.push({ file, line: 0, kind: 'PARSE_ERROR', msg: e.message })
    continue
  }
  const bindings = new Map() // local name -> resolved path
  const dir = path.dirname(file)
  function resolveReq(spec) {
    if (!spec.startsWith('.')) return null
    try { return require.resolve(path.resolve(dir, spec)) } catch { return 'UNRESOLVED:' + spec }
  }
  walk.simple(ast, {
    VariableDeclarator(n) {
      const init = n.init
      if (!init) return
      let call = init
      if (call.type === 'CallExpression' && call.callee.name === '__importStar') call = call.arguments[0]
      if (call && call.type === 'CallExpression' && call.callee.name === 'require' && call.arguments[0] && call.arguments[0].type === 'Literal') {
        const spec = call.arguments[0].value
        const rp = resolveReq(spec)
        if (rp && rp.startsWith('UNRESOLVED:')) {
          issues.push({ file, line: n.loc.start.line, kind: 'UNRESOLVED_REQUIRE', msg: spec })
          return
        }
        if (n.id.type === 'Identifier') {
          if (rp) bindings.set(n.id.name, rp)
        } else if (n.id.type === 'ObjectPattern' && rp) {
          const ex = loadExports(rp)
          for (const p of n.id.properties) {
            if (p.type === 'Property' && p.key.name && ex && !('__loadError' in ex) && !(p.key.name in ex)) {
              issues.push({ file, line: n.loc.start.line, kind: 'MISSING_DESTRUCTURED', msg: `${p.key.name} from ${spec}` })
            }
          }
        }
      }
    }
  })
  walk.simple(ast, {
    MemberExpression(n) {
      if (n.object.type !== 'Identifier' || n.computed || n.property.type !== 'Identifier') return
      const rp = bindings.get(n.object.name)
      if (!rp) return
      const ex = loadExports(rp)
      if (!ex) return
      if ('__loadError' in ex) {
        issues.push({ file, line: n.loc.start.line, kind: 'LOAD_ERROR', msg: `${rp}: ${ex.__loadError}` })
        return
      }
      if (!(n.property.name in ex) && n.property.name !== 'default' && n.property.name !== '__esModule') {
        issues.push({ file, line: n.loc.start.line, kind: 'MISSING_EXPORT', msg: `${n.object.name}.${n.property.name} (${path.relative(ROOT, rp)})` })
      }
    }
  })
}
const seen = new Set()
const out = issues.filter(i => { const k = `${i.file}:${i.line}:${i.kind}:${i.msg}`; if (seen.has(k)) return false; seen.add(k); return true })
for (const i of out) console.log(`${path.relative(ROOT, i.file)}:${i.line}  ${i.kind}  ${i.msg}`)
console.log(`\nfiles=${files.length} issues=${out.length}`)
if (out.length) process.exit(1)
