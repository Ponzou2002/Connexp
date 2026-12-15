const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const yaml = require('js-yaml')
const { read, restore, base, definitionFile, schema } = require('./model.cjs')

function serialize({ definition, components }) {
  const dump = value => yaml.dump(value, { schema, lineWidth: -1 })
  const files = new Map([[definitionFile, dump(definition)]])
  for (const [id, item] of components) {
    files.set(base(id) + '.md', item.body)
    files.set(base(id) + '.yaml', dump(item.metadata))
  }
  return files
}

// Stage on the same volume. Keep originals until all replacements succeed.
function commit(root, originals, changes) {
  if (!changes.size) return
  const stage = fs.mkdtempSync(path.join(root, '.connexp-'))
  const applied = []
  let keepBackups = false
  try {
    for (const [file, value] of changes) {
      fs.writeFileSync(path.join(stage, path.basename(file)), value, { flag: 'wx' })
      const target = path.join(root, file)
      const old = originals.get(file)
      if (old ? !fs.readFileSync(target).equals(old) : fs.existsSync(target)) {
        throw new Error(file + ': changed during edit')
      }
      if (old) fs.writeFileSync(path.join(stage, path.basename(file) + '.bak'), old)
    }
    for (const file of changes.keys()) {
      const target = path.join(root, file)
      const source = path.join(stage, path.basename(file))
      fs.renameSync(source, target)
      applied.push({ target, backup: originals.has(file) && source + '.bak' })
    }
  } catch (error) {
    const errors = [error]
    for (const { target, backup } of applied.reverse()) {
      try {
        if (backup) fs.renameSync(backup, target)
        else fs.unlinkSync(target)
      } catch (failure) { errors.push(failure) }
    }
    keepBackups = errors.length > 1
    if (keepBackups) throw new AggregateError(errors, 'Rollback incomplete. Inspect ' + stage)
    throw error
  } finally {
    if (!keepBackups) fs.rmSync(stage, { recursive: true })
  }
}

function edit(root, update) {
  const { data, files } = read(root)
  const before = serialize(data)
  const { definition, components } = data
  function component(id) {
    if (!components.has(id)) throw new Error('unknown component: ' + id)
    return components.get(id)
  }
  const result = update({
    layer(name) {
      const id = randomUUID()
      definition.layers.push({ id, name })
      return id
    },
    group(name, layer, parent = null) {
      const id = randomUUID()
      definition.groups.push({ id, name, layer, parent })
      return id
    },
    create(title, body = '') {
      const id = randomUUID()
      components.set(id, { body, metadata: {
        id, title, physical: { incoming: [] }, logical: { groups: [], related: [] }, custom: {}
      } })
      return id
    },
    component,
    connect(from, to) {
      component(to).metadata.physical.incoming.push({ component: from })
    },
    disconnect(from, to) {
      const edges = component(to).metadata.physical.incoming
      const index = edges.findIndex(edge => edge.component === from)
      if (index < 0) throw new Error('missing physical edge')
      edges.splice(index, 1)
    }
  })
  if (result?.then) throw new Error('edit requires a synchronous callback')
  restore(data)
  const changes = new Map([...serialize(data)].filter(([file, value]) => before.get(file) !== value))
  commit(root, files, changes)
  return result
}

module.exports = { edit }
