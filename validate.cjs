const { load } = require('./model.cjs')
try {
  if (process.argv.length !== 3) throw new Error('Usage: node validate.cjs <data-root>')
  const { graph, groups, layers } = load(process.argv[2])
  let physical = 0, logical = 0
  for (const node of graph.values()) {
    physical += node.incoming.size
    logical += node.related.size / 2
  }
  console.log({ components: graph.size, layers: layers.size, groups: groups.size, physical, logical })
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
