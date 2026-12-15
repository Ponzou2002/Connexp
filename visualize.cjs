const fs = require('node:fs')
const path = require('node:path')
const { instance } = require('@viz-js/viz')
const { load } = require('./model.cjs')

const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const colors = {
  component: ['#f3f8ff', '#779bc4'], group: ['#d9f3ec', '#279581'],
  layer: ['#153854', '#153854'], outside: ['#fff0dc', '#d16b19'],
  unassigned: ['#f3f4f6', '#94a3b8']
}

function diagrams({ components, graph, groups, layers }, scope) {
  const matches = [...groups.values()].filter(g => g.entry.name === scope || g.entry.id === scope)
  if (matches.length !== 1) throw new Error('Specify a unique group name or UUID: ' + scope)
  const { members, entry } = matches[0]
  const labels = new Map([...components].map(([id, c], i) =>
    [id, String(i + 1).padStart(2, '0') + '  ' + c.metadata.title]))
  function chart(title, note, kind) {
    return { title, note, kind, nodes: new Map(), edges: [], details: [] }
  }
  function add(view, id, type = 'component', label = labels.get(id)) {
    view.nodes.set(id, { type, label })
  }
  const all = chart('Physical Context', '矢印は派生元から派生先へ。孤立した Component も表示。', 'physical')
  const scoped = chart('Physical Context ｜ ' + entry.name,
    '青は所属、橙は範囲外。橙の破線は境界を越える接続。範囲外同士の接続は省略。', 'physical')
  const logical = chart('Logical Graph', '線は無向の関連。関連のない Component は図の下に掲載。', 'logical')
  for (const [id, node] of graph) {
    add(all, id)
    if (members.has(id)) add(scoped, id)
    if (node.related.size) add(logical, id)
    else logical.details.push(labels.get(id))
    for (const to of node.related) if (id < to) logical.edges.push([id, to])
    for (const to of node.outgoing) {
      all.edges.push([id, to])
      if (!members.has(id) && !members.has(to)) continue
      const crossing = members.has(id) !== members.has(to)
      if (crossing) {
        add(scoped, members.has(id) ? to : id, 'outside')
        scoped.details.push((members.has(id) ? '内 → 外　' : '外 → 内　') + labels.get(id) + '　→　' + labels.get(to))
      }
      scoped.edges.push([id, to, crossing])
    }
  }
  scoped.caption = '境界を越える接続'
  logical.caption = '関連なし'
  const trees = []
  for (const [layerId, layer] of layers) {
    const tree = chart('Logical Tree ｜ ' + layer.entry.name,
      '左から Layer、緑の Group、青の直接所属 Component。括弧内は子孫を含む件数。灰色の未分類は表示用。', 'tree')
    add(tree, 'root', 'layer', layer.entry.name)
    const remaining = new Set(components.keys())
    for (const [id, g] of groups) {
      if (g.entry.layer !== layerId) continue
      const key = 'g' + id
      add(tree, key, 'group', g.entry.name + ' (' + g.members.size + ')')
      tree.edges.push([g.entry.parent ? 'g' + g.entry.parent : 'root', key])
      for (const member of g.direct) {
        remaining.delete(member)
        add(tree, member)
        tree.edges.push([key, member])
      }
    }
    if (remaining.size) {
      add(tree, 'none', 'unassigned', '未分類 (' + remaining.size + ')')
      tree.edges.push(['root', 'none'])
      for (const id of remaining) {
        add(tree, id)
        tree.edges.push(['none', id])
      }
    }
    trees.push(tree)
  }
  return [all, ...trees, logical, scoped]
}

// Only generated identifiers and label placeholders enter DOT. Fixed dimensions
// avoid relying on the WASM font metrics for Japanese text.
function render(viz, view) {
  if (!view.nodes.size) return '<p>表示対象なし</p>'
  const ids = new Map(), lines = []
  const tree = view.kind === 'tree', directed = view.kind === 'physical'
  const dot = ['digraph {', 'graph [bgcolor="transparent" pad=0.2 nodesep=0.22 ranksep=0.55 rankdir=' + (tree ? 'LR' : 'TB') + ']',
    'node [shape=box style="rounded,filled" fixedsize=true fontsize=14 fontname="sans-serif"]',
    'edge [color="#526f8e" penwidth=1.6 arrowsize=0.75 dir=' + (directed ? 'forward' : 'none') + ']']
  if (view.kind === 'logical') dot.push('graph [pack=22 packmode="array2"]')
  for (const [key, { type, label }] of view.nodes) {
    const id = 'n' + ids.size
    ids.set(key, id)
    const [fill, stroke] = colors[type]
    const chunks = label.replace(/\s+/g, ' ').match(/.{1,17}/gu) || ['']
    const tokens = chunks.map(s => 'L' + (lines.push(s) - 1))
    const width = Math.max(...chunks.map(s => [...s].length)) * 15 + 26
    dot.push(`${id} [label="${tokens.join('\\n')}" width=${width / 72} height=${(chunks.length * 18 + 20) / 72} fillcolor="${fill}" color="${stroke}" fontcolor="${type === 'layer' ? 'white' : '#172f46'}"]`)
  }
  for (const [a,b,crossing] of view.edges) {
    dot.push(ids.get(a) + ' -> ' + ids.get(b) + (crossing ? ' [style=dashed color="#cc570e" penwidth=2.5]' : ''))
  }
  const svg = viz.renderString(dot.join('\n') + '\n}', { format: 'svg' })
  return svg.slice(svg.indexOf('<svg ')).replace(/>L(\d+)<\/text>/g, (_, i) => '>' + escape(lines[i]) + '</text>')
}

async function report(data, scope) {
  const views = diagrams(data, scope)
  const viz = await instance()
  const nav = views.map((v,i) => `<a href="#v${i}">${escape(v.title)}</a>`).join('')
  const sections = views.map((v,i) => {
    const counts = Object.keys(colors).map(type => [...v.nodes.values()].filter(n => n.type === type).length)
    const stats = [counts[0] + ' Component', counts[1] && counts[1] + ' Group',
      counts[3] && counts[3] + ' 範囲外', v.kind !== 'tree' && v.edges.length + ' 接続'].filter(Boolean).join('　')
    return `<section id="v${i}"><small>0${i+1}　/　${stats}</small><h2>${escape(v.title)}</h2>
      <p>${v.note}</p><div class="canvas">${render(viz,v)}</div>
      ${v.details.length ? '<h3>' + v.caption + '（' + v.details.length + '）</h3><ul>' +
        v.details.map(s => '<li>' + escape(s) + '</li>').join('') + '</ul>' : ''}
      <a href="#top">↑ 目次へ</a></section>`
  }).join('')
  return `<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Connexp | Context maps</title>
<style>
body{background:#eff4f7;color:#16344d;font:16px/1.7 system-ui,sans-serif;margin:3vw}
h1,h2,p{margin:.35em 0}small,a{color:#096d66;font-weight:600}
nav{display:flex;flex-wrap:wrap;gap:8px 24px;margin:22px 0}
section{padding:2vw;background:white;border-radius:16px;margin:28px 0}
.canvas{overflow:auto;border-block:1px solid #dce5ed;margin:18px 0}
svg{display:block;margin:auto;max-width:100%;height:auto;min-width:960px}text{font-family:"Yu Gothic UI",sans-serif}
li{margin:6px 0} @media print{section{break-before:page}svg{width:100%;min-width:0;height:auto}}
</style><body id="top"><small>CONNEXP　/　CONTEXT MAPS</small>
<h1>コンテキストの構造</h1>
<p>Component ${data.components.size} 件。先頭の番号はこの資料内で共通です。横に長い図はスクロールして閲覧できます。</p>
<nav>${nav}</nav>${sections}</body></html>`
}

if (require.main === module) {
  const [, , root, scope = 'Connexp'] = process.argv
  async function main() {
    if (!root) throw new Error('Usage: node visualize.cjs <data-root> [group-name-or-id]')
    const html = await report(load(root), scope)
    const out = path.join(__dirname, 'out')
    fs.mkdirSync(out, { recursive: true })
    const target = path.join(out, 'contexts.html')
    fs.writeFileSync(target, html)
    console.log(target)
  }
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}
module.exports = { diagrams, report }
