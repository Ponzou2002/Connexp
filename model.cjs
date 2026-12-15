const fs = require('node:fs')
const path = require('node:path')
const yaml = require('js-yaml')

const definitionFile = 'Definition.yaml'
const base = id => 'Components/' + id
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const schema = yaml.CORE_SCHEMA

function check(ok, message) {
  if (!ok) throw new Error(message)
}
function at(file, fn) {
  try { return fn() }
  catch (error) { throw new Error(file + ': ' + error.message, { cause: error }) }
}
function record(value, field) {
  check(value && typeof value === 'object' && !Array.isArray(value), field + ' must be a mapping')
  return value
}
function list(value, field) {
  check(Array.isArray(value), field + ' must be an array')
  return value
}
function string(value, field) {
  check(typeof value === 'string', field + ' must be a string')
}
function unique(set, id, field) {
  check(!set.has(id), 'duplicate ' + field + ': ' + id)
  set.add(id)
}

function tree(d) {
  check(record(d, 'definition').schema_version === 1, 'expected schema_version 1')
  const layers = new Map(), groups = new Map(), fields = new Map()
  for (const [key, index] of [['layers', layers], ['groups', groups], ['custom_fields', fields]]) {
    for (const entry of list(d[key], key)) {
      const { id, name } = record(entry, key)
      string(name, key + '.name')
      string(id, key + '.id')
      check(index === fields ? id.length : uuid.test(id), 'invalid ' + key + ' id: ' + id)
      check(!index.has(id), 'duplicate ' + key + ' id: ' + id)
      if (index === fields) check(entry.type === 'string', 'unsupported type for ' + id)
      index.set(id, { entry, children: [], direct: new Set(), members: new Set() })
    }
  }
  for (const [id, node] of groups) {
    const { layer, parent } = node.entry
    check(layers.has(layer), id + ' unknown layer: ' + layer)
    const owner = parent === null ? layers.get(layer) : groups.get(parent)
    check(owner, id + ' unknown parent: ' + parent)
    check(parent === null || owner.entry.layer === layer, id + ' parent in another layer')
    owner.children.push(id)
    const seen = new Set()
    for (let p = id; p !== null; p = groups.get(p)?.entry.parent ?? null) {
      check(!seen.has(p), 'group cycle: ' + p)
      seen.add(p)
    }
  }
  return { layers, groups, fields }
}

function restore({ definition, components }) {
  const indexes = at(definitionFile, () => tree(definition))
  const { groups, fields } = indexes
  const graph = new Map()
  const ids = new Set()
  for (const [id, item] of components) {
    at(base(id) + '.yaml', () => {
      const m = record(item.metadata, 'metadata')
      unique(ids, m.id, 'component id')
    })
  }
  for (const [id, item] of components) {
    at(base(id) + '.yaml', () => {
      const m = item.metadata
      check(uuid.test(id) && m.id === id, 'invalid UUID or filename/id mismatch: ' + m.id)
      string(m.title, 'title')
      string(item.body, 'body')
      graph.set(id, { incoming: new Set(), outgoing: new Set(), related: new Set() })
    })
  }
  for (const [id, { metadata: m }] of components) {
    at(base(id) + '.yaml', () => {
      const node = graph.get(id)
      function endpoint(other) {
        check(graph.has(other), 'unknown component: ' + other)
        check(id !== other, 'self reference')
        return graph.get(other)
      }
      for (const edge of list(m.physical?.incoming, 'physical.incoming')) {
        const from = record(edge, 'incoming').component
        endpoint(from).outgoing.add(id)
        unique(node.incoming, from, 'incoming')
      }
      for (const other of list(m.logical?.related, 'logical.related')) {
        const target = endpoint(other)
        unique(node.related, other, 'related')
        check(id < other, 'related must be stored on smaller UUID: ' + other)
        target.related.add(id)
      }
      const assigned = new Set()
      for (const group of list(m.logical.groups, 'logical.groups')) {
        const g = groups.get(group)
        check(g, 'unknown group: ' + group)
        unique(assigned, g.entry.layer, 'membership in layer')
        g.direct.add(id)
        for (let p = g; p; p = groups.get(p.entry.parent)) p.members.add(id)
      }
      for (const [key, value] of Object.entries(record(m.custom, 'custom'))) {
        check(fields.has(key), 'unknown custom field: ' + key)
        string(value, 'custom.' + key)
      }
    })
  }
  return { ...indexes, graph }
}

function read(root) {
  const files = new Map()
  function get(file) {
    return at(file, () => {
      const bytes = fs.readFileSync(path.join(root, file))
      files.set(file, bytes)
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      return file.endsWith('.md') ? text : yaml.load(text, { schema })
    })
  }
  const definition = get(definitionFile)
  const components = new Map()
  const names = new Set(fs.readdirSync(path.join(root, 'Components')).sort())
  for (const name of names) {
    if (!/\.(md|yaml)$/i.test(name)) continue
    const id = path.parse(name).name
    check(uuid.test(id) && /\.(md|yaml)$/.test(name), 'Components/' + name + ': invalid filename')
    for (const ext of ['.md', '.yaml']) {
      check(names.has(id + ext), base(id) + ext + ': missing pair')
    }
    if (!components.has(id)) components.set(id, {
      body: get(base(id) + '.md'), metadata: get(base(id) + '.yaml')
    })
  }
  const data = { definition, components }
  return { data, files, view: restore(data) }
}

function load(root) {
  const { data, view } = read(root)
  return { ...data, ...view }
}

module.exports = { load, read, restore, schema, base, definitionFile }
