const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { load, base } = require('./model.cjs')
const { edit } = require('./edit.cjs')
const { diagrams, report } = require('./visualize.cjs')

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'connexp-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = name => path.join(root, name)
  fs.mkdirSync(file('Components'))
  fs.writeFileSync(file('Definition.yaml'), [
    'schema_version: 1', 'layers: []', 'groups: []',
    'custom_fields: [{id: status, name: Status, type: string}]'
  ].join('\n'))
  return edit(root, ({ layer, group, create, connect, component }) => {
    const l = layer('L'), parent = group('P', l), child = group('C', l, parent)
    const other = group('X', layer('Other'))
    const [a,b,c,d,e] = ['A','B','C','D','E'].map(name => create(name, '# 本文\r\n'))
    connect(a,b)
    connect(a,c)
    connect(b,d)
    connect(c,d)
    component(a).metadata.logical.groups = [child, other]
    const [lo, hi] = [a,d].sort()
    component(lo).metadata.logical.related.push(hi)
    return { root, file, l, parent, child, other, a,b,c,d,e,lo,hi }
  })
}

test('branch, merge, isolation, independent layers, inherited membership and symmetric links', t => {
  const { root,l,parent,child,other,a,b,c,d,e } = fixture(t)
  const { layers, groups, graph } = load(root)
  assert.deepEqual(layers.get(l).children, [parent])
  assert.deepEqual(groups.get(parent).children, [child])
  assert.equal(groups.get(parent).direct.size, 0)
  assert.ok(groups.get(parent).members.has(a))
  assert.ok(groups.get(other).direct.has(a))
  assert.deepEqual(graph.get(a).outgoing, new Set([b,c]))
  assert.deepEqual(graph.get(d).incoming, new Set([b,c]))
  assert.ok(graph.get(a).related.has(d) && graph.get(d).related.has(a))
  assert.deepEqual(graph.get(e), { incoming: new Set(), outgoing: new Set(), related: new Set() })
})

test('views preserve directions, inherited scope, unassigned nodes and isolated components', async t => {
  const { root,a,b,c,d,e,lo,hi,parent,child } = fixture(t)
  edit(root, ({ component, connect }) => {
    component(a).metadata.title = '<script>alert(1)</script>'
    connect(e,a)
  })
  const data = load(root)
  const [all,tree,other,logical,scope] = diagrams(data, parent)
  assert.equal(all.edges.length, 5)
  assert.equal(all.nodes.size, 5)
  assert.ok(tree.edges.some(([x,y]) => x === 'g' + child && y === a))
  assert.ok(!tree.edges.some(([x,y]) => x === 'g' + parent && y === a))
  assert.ok(other.edges.some(([x,y]) => x === 'none' && y === e))
  assert.deepEqual(logical.edges, [[lo,hi]])
  assert.equal(logical.details.length, 3)
  assert.deepEqual(new Set(scope.edges), new Set([[e,a,true],[a,b,true],[a,c,true]]))
  assert.equal(scope.nodes.get(e).type, 'outside')
  assert.ok(!scope.nodes.has(d))
  assert.throws(() => diagrams(data, 'missing'), /unique group/)
  const html = await report(data, 'P')
  assert.equal(html.match(/<svg /g).length, 5)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<script>|>L\d+<\/text>/)
})

test('reverse, unlink, reassign and reload with untouched files preserved', t => {
  const { root,file,a,b,c,d,e,parent } = fixture(t)
  const untouched = file(base(e) + '.yaml')
  fs.appendFileSync(untouched, '# keep\n')
  edit(root, ({ component, connect, disconnect }) => {
    disconnect(a,b)
    connect(b,a)
    disconnect(a,c)
    component(b).body = '更新'
    const m = component(a).metadata
    m.title = '改題'
    m.custom.status = 'true'
    m.logical.groups = [parent]
  })
  const { components, graph, groups } = load(root)
  assert.equal(components.get(a).body, '# 本文\r\n')
  assert.equal(components.get(b).body, '更新')
  assert.equal(components.get(a).metadata.title, '改題')
  assert.equal(components.get(a).metadata.custom.status, 'true')
  assert.ok(groups.get(parent).direct.has(a))
  assert.equal(graph.get(a).outgoing.size, 0)
  assert.deepEqual(graph.get(b).outgoing, new Set([a,d]))
  assert.ok(graph.get(a).related.has(d))
  assert.match(fs.readFileSync(untouched, 'utf8'), /# keep/)
})

for (const [reason, corrupt] of [
  ['duplicate membership', (m,f) => m.logical.groups.push(f.parent)],
  ['unknown component', m => m.physical.incoming.push({ component: 'missing' })],
  ['unknown group', m => m.logical.groups.push('missing')],
  ['self reference', m => m.physical.incoming.push({ component: m.id })],
  ['duplicate incoming', (m,f) => m.physical.incoming.push({ component: f.e }, { component: f.e })],
  ['unknown custom', m => m.custom.unknown = 'x'],
  ['must be a string', m => m.custom.status = false],
  ['must be an array', m => delete m.logical.groups],
  ['filename/id mismatch', m => m.id = 'wrong']
]) {
  test('reject before writing: ' + reason, t => {
    const f = fixture(t)
    assert.throws(() => edit(f.root, ({ component }) => {
      component(f.b).body = 'discard'
      corrupt(component(f.a).metadata, f)
    }), new RegExp(f.a + '.yaml: .*' + reason))
    assert.equal(load(f.root).components.get(f.b).body, '# 本文\r\n')
  })
}

for (const [reason, change] of [
  ['group cycle', d => d.groups[0].parent = d.groups[1].id],
  ['duplicate groups', d => d.groups.push(d.groups[0])],
  ['unknown layer', d => d.groups[0].layer = 'missing'],
  ['another layer', d => d.groups[1].parent = d.groups[2].id],
  ['unknown parent', d => d.groups[1].parent = 'missing']
]) {
  test(reason, t => {
    const { root,file } = fixture(t)
    const d = load(root).definition
    change(d)
    fs.writeFileSync(file('Definition.yaml'), JSON.stringify(d))
    assert.throws(() => load(root), new RegExp('Definition.yaml: .*' + reason))
  })
}

test('missing pairs, duplicate keys, unsafe tags and misplaced related links', t => {
  const { root,file,hi,lo,e } = fixture(t)
  assert.throws(() => edit(root, ({ component }) => {
    component(lo).metadata.logical.related = []
    component(hi).metadata.logical.related = [lo]
  }), /smaller UUID/)
  const meta = file(base(e) + '.yaml')
  fs.appendFileSync(meta, 'id: duplicate\n')
  assert.throws(() => load(root), /yaml: duplicated mapping key/)
  fs.writeFileSync(meta, '!!js/function "function () {}"')
  assert.throws(() => load(root), /unknown tag/)
  fs.unlinkSync(meta)
  assert.throws(() => load(root), /yaml: missing pair/)
  fs.writeFileSync(meta, '')
  fs.unlinkSync(file(base(e) + '.md'))
  assert.throws(() => load(root), /md: missing pair/)
})

test('duplicate component ids are reported regardless of filename order', t => {
  const { root,file,lo,hi } = fixture(t)
  fs.copyFileSync(file(base(hi) + '.yaml'), file(base(lo) + '.yaml'))
  assert.throws(() => load(root), /duplicate component id/)
})

test('an external edit to a target is preserved', t => {
  const { root,file,a } = fixture(t)
  assert.throws(() => edit(root, ({ component }) => {
    component(a).body = 'local'
    fs.writeFileSync(file(base(a) + '.md'), 'external')
  }), /changed during edit/)
  assert.equal(load(root).components.get(a).body, 'external')
})

test('rollback restores replaced files and removes incomplete pairs', t => {
  const { root,file,a } = fixture(t)
  const rename = fs.renameSync
  const before = fs.readdirSync(file('Components'))
  const mock = t.mock.method(fs, 'renameSync', (src,dst) => {
    if (dst.endsWith('.yaml')) throw new Error('simulated failure')
    rename(src,dst)
  })
  assert.throws(() => edit(root, ({ component, create }) => {
    component(a).body = 'discard'
    create('new')
  }), /simulated failure/)
  mock.mock.restore()
  assert.deepEqual(fs.readdirSync(file('Components')), before)
  assert.equal(load(root).components.get(a).body, '# 本文\r\n')
})
