'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildGraph,
  buildTocNodes,
  buildTocEdges,
  buildContainsEdges,
  buildEntityNodes,
  buildConceptNodes,
  buildReferenceNodes,
  buildAssetNodes,
  buildEntityEdges,
  buildConceptEdges,
  buildReferenceEdges,
  buildAssetEdges,
  buildNextPreviousEdges,
  buildDocumentSegmentEdges,
  buildSegmentNodes,
  entityNodeId,
  conceptNodeId,
  referenceNodeId,
  assetNodeId,
  headingNodeId
} = require('../index.js');

function makeDoc(overrides = {}) {
  return {
    id: 'doc:test123',
    source: { format: 'pdf', hash: 'abc123', path: '/test.pdf' },
    metadata: { title: 'Test Document', pageCount: 10 },
    assets: [],
    relations: [],
    ...overrides
  };
}

function makeSeg(id, order, headingPath = [], enrichment = null, assets = []) {
  const seg = {
    id,
    docId: 'doc:test123',
    order,
    type: 'content',
    cohesion: 0.8,
    splitReason: 'semantic_boundary',
    size: { chars: 100, words: 20, tokens: 25 },
    pageRange: { from: 1, to: 1 },
    headingPath,
    assets,
    blocks: [{ id: `block:${id}`, type: 'paragraph', content: 'Test content' }],
    context: { headings: headingPath.map(h => ({ level: h.level, title: h.title })) },
    toText: function() { return this.blocks.map(b => b.content).join('\n\n'); }
  };
  if (enrichment) {
    seg.enrichmentJson = JSON.stringify(enrichment);
  }
  return seg;
}

function makeHeading(blockId, level, title) {
  return { blockId, level, title };
}

test('buildGraph: crea nodo document con id y metadatos', () => {
  const doc = makeDoc();
  const segments = [makeSeg('seg1', 0)];
  const { nodes, edges, stats } = buildGraph(doc, segments);

  const docNode = nodes.find(n => n.id === 'document:doc:test123');
  assert.ok(docNode, 'debe existir nodo document');
  assert.equal(docNode.kind, 'document');
  assert.ok(docNode.dataJson.includes('doc:test123'));
  assert.equal(stats.nodes.documents, 1);
});

test('buildGraph: crea nodos segment con datos completos', () => {
  const doc = makeDoc();
  const segments = [makeSeg('seg1', 0), makeSeg('seg2', 1)];
  const { nodes, stats } = buildGraph(doc, segments);

  const segNodes = nodes.filter(n => n.kind === 'segment');
  assert.equal(segNodes.length, 2);
  assert.equal(stats.nodes.segments, 2);

  const seg1 = segNodes.find(n => n.id === 'segment:seg1');
  assert.ok(seg1);
  const data = JSON.parse(seg1.dataJson);
  assert.equal(data.order, 0);
  assert.equal(data.type, 'content');
  assert.equal(data.tokens, 25);
});

test('buildGraph: TOC jerárquico con CHILD_OF y CONTAINS', () => {
  const doc = makeDoc();
  const h1 = makeHeading('h1', 1, 'Capítulo 1');
  const h2 = makeHeading('h2', 2, 'Sección 1.1');
  const h3 = makeHeading('h3', 3, 'Subsección 1.1.1');

  const segments = [
    makeSeg('seg1', 0, [h1]),
    makeSeg('seg2', 1, [h1, h2]),
    makeSeg('seg3', 2, [h1, h2, h3])
  ];

  const { nodes, edges, stats } = buildGraph(doc, segments);

  const headingNodes = nodes.filter(n => n.kind === 'heading');
  assert.equal(headingNodes.length, 3, 'tres headings únicos');
  assert.equal(stats.nodes.headings, 3);

  const childOfEdges = edges.filter(e => e.type === 'CHILD_OF');
  assert.equal(childOfEdges.length, 2, 'h2->h1 y h3->h2');

  const hasHeadingEdges = edges.filter(e => e.type === 'HAS_HEADING');
  assert.equal(hasHeadingEdges.length, 1, 'doc->h1');

  const containsEdges = edges.filter(e => e.type === 'CONTAINS');
  assert.equal(containsEdges.length, 3, 'cada heading contiene su segmento hoja');
});

test('buildGraph: dedup global de entidades (case-insensitive)', () => {
  const doc = makeDoc();
  const enrichment = {
    entities: [
      { name: 'NASA', type: 'ORG', count: 2 },
      { name: 'nasa', type: 'ORG', count: 1 },
      { name: 'Elon Musk', type: 'PERSON', count: 1 }
    ],
    concepts: [],
    links: []
  };

  const segments = [
    makeSeg('seg1', 0, [], enrichment),
    makeSeg('seg2', 1, [], { entities: [{ name: 'NASA', type: 'ORG', count: 3 }], concepts: [], links: [] })
  ];

  const { nodes, edges, stats } = buildGraph(doc, segments);

  const entityNodes = nodes.filter(n => n.kind === 'entity');
  assert.equal(entityNodes.length, 2, 'NASA dedup a 1, Elon Musk = 1');
  assert.equal(stats.nodes.entities, 2);

  const nasaNode = entityNodes.find(n => JSON.parse(n.dataJson).name.toLowerCase() === 'nasa');
  assert.ok(nasaNode);
  assert.equal(JSON.parse(nasaNode.dataJson).count, 6, '2+1+3 = 6');

  const mentionEdges = edges.filter(e => e.type === 'MENTIONS');
  assert.equal(mentionEdges.length, 3, '3 segmentos mencionan entidades');
});

test('buildGraph: dedup global de conceptos (case-insensitive)', () => {
  const doc = makeDoc();
  const enrichment1 = { entities: [], concepts: ['Inteligencia Artificial', 'Machine Learning'], links: [] };
  const enrichment2 = { entities: [], concepts: ['inteligencia artificial', 'Deep Learning'], links: [] };

  const segments = [
    makeSeg('seg1', 0, [], enrichment1),
    makeSeg('seg2', 1, [], enrichment2)
  ];

  const { nodes, stats } = buildGraph(doc, segments);

  const conceptNodes = nodes.filter(n => n.kind === 'concept');
  assert.equal(conceptNodes.length, 3, 'IA dedup, ML, DL');
  assert.equal(stats.nodes.concepts, 3);

  const iaNode = conceptNodes.find(n => JSON.parse(n.dataJson).name.toLowerCase() === 'inteligencia artificial');
  assert.ok(iaNode);
  assert.equal(JSON.parse(iaNode.dataJson).count, 2);
});

test('buildGraph: references con refKind url', () => {
  const doc = makeDoc();
  const enrichment1 = {
    entities: [], concepts: [],
    links: [{ url: 'https://example.com/paper', label: 'Paper 1', type: 'reference' }]
  };
  const enrichment2 = {
    entities: [], concepts: [],
    links: [{ url: 'https://example.com/paper', label: 'Same Paper', type: 'source' }]
  };

  const segments = [
    makeSeg('seg1', 0, [], enrichment1),
    makeSeg('seg2', 1, [], enrichment2)
  ];

  const { nodes, edges, stats } = buildGraph(doc, segments);

  const refNodes = nodes.filter(n => n.kind === 'reference');
  assert.equal(refNodes.length, 1, 'URL dedup');
  assert.equal(stats.nodes.references, 1);

  const refData = JSON.parse(refNodes[0].dataJson);
  assert.equal(refData.refKind, 'url');
  assert.equal(refData.count, 2);

  const citeEdges = edges.filter(e => e.type === 'CITES');
  assert.equal(citeEdges.length, 2, 'dos segmentos citan la misma ref');
  assert.ok(JSON.parse(citeEdges[0].propsJson).label.includes('Paper'));
});

test('buildGraph: assets con HAS_ASSET (doc) y USED_IN (segment)', () => {
  const doc = makeDoc({
    assets: [
      { id: 'asset:img1', hash: 'h1', kind: 'image', mimeType: 'image/png', width: 100, height: 100 },
      { id: 'asset:img2', hash: 'h2', kind: 'image', mimeType: 'image/jpeg', width: 200, height: 200 }
    ]
  });

  const segments = [
    makeSeg('seg1', 0, [], null, [{ id: 'asset:img1', role: 'illustrates' }]),
    makeSeg('seg2', 1, [], null, [{ id: 'asset:img1', role: 'caption' }, { id: 'asset:img2', role: 'inline' }])
  ];

  const { nodes, edges, stats } = buildGraph(doc, segments);

  const assetNodes = nodes.filter(n => n.kind === 'asset');
  assert.equal(assetNodes.length, 2);
  assert.equal(stats.nodes.assets, 2);

  const hasAssetEdges = edges.filter(e => e.type === 'HAS_ASSET');
  assert.equal(hasAssetEdges.length, 2, 'doc tiene 2 assets');

  const usedInEdges = edges.filter(e => e.type === 'USED_IN');
  assert.equal(usedInEdges.length, 3, 'img1 en 2 segmentos, img2 en 1');

  const img1UsedIn = usedInEdges.filter(e => e.source === 'asset:asset:img1');
  assert.equal(img1UsedIn.length, 2);
  const roles = img1UsedIn.map(e => JSON.parse(e.propsJson).role).sort();
  assert.deepEqual(roles, ['caption', 'illustrates']);
});

test('buildGraph: NEXT y PREVIOUS en orden de lectura', () => {
  const doc = makeDoc();
  const segments = [
    makeSeg('seg1', 0),
    makeSeg('seg2', 1),
    makeSeg('seg3', 2)
  ];

  const { edges, stats } = buildGraph(doc, segments);

  const nextEdges = edges.filter(e => e.type === 'NEXT');
  const prevEdges = edges.filter(e => e.type === 'PREVIOUS');

  assert.equal(nextEdges.length, 2);
  assert.equal(prevEdges.length, 2);
  assert.equal(stats.edges.next, 2);
  assert.equal(stats.edges.previous, 2);

  assert.equal(nextEdges[0].source, 'segment:seg1');
  assert.equal(nextEdges[0].target, 'segment:seg2');
  assert.equal(nextEdges[1].source, 'segment:seg2');
  assert.equal(nextEdges[1].target, 'segment:seg3');

  assert.equal(prevEdges[0].source, 'segment:seg2');
  assert.equal(prevEdges[0].target, 'segment:seg1');
  assert.equal(prevEdges[1].source, 'segment:seg3');
  assert.equal(prevEdges[1].target, 'segment:seg2');
});

test('buildGraph: HAS_SEGMENT con order y type', () => {
  const doc = makeDoc();
  const segments = [
    makeSeg('seg1', 0),
    makeSeg('seg2', 1)
  ];

  const { edges } = buildGraph(doc, segments);

  const hasSegmentEdges = edges.filter(e => e.type === 'HAS_SEGMENT');
  assert.equal(hasSegmentEdges.length, 2);

  const props1 = JSON.parse(hasSegmentEdges[0].propsJson);
  assert.equal(props1.order, 0);
  assert.equal(props1.type, 'content');
});

test('buildGraph: stats completos', () => {
  const doc = makeDoc({
    assets: [{ id: 'asset:a1', hash: 'h', kind: 'image' }]
  });
  const segments = [
    makeSeg('seg1', 0, [makeHeading('h1', 1, 'Cap 1')], {
      entities: [{ name: 'Ent1', type: 'ORG', count: 1 }],
      concepts: ['Concepto1'],
      links: [{ url: 'http://ref.com', label: 'Ref', type: 'reference' }]
    }, [{ id: 'asset:a1', role: 'illustrates' }])
  ];

  const { stats } = buildGraph(doc, segments);

  assert.equal(stats.nodes.total, 7); // doc + seg + heading + entity + concept + ref + asset
  assert.equal(stats.nodes.documents, 1);
  assert.equal(stats.nodes.segments, 1);
  assert.equal(stats.nodes.headings, 1);
  assert.equal(stats.nodes.entities, 1);
  assert.equal(stats.nodes.concepts, 1);
  assert.equal(stats.nodes.references, 1);
  assert.equal(stats.nodes.assets, 1);

  assert.ok(stats.edges.total > 0);
});

test('buildGraph: valida entrada document', () => {
  assert.throws(() => buildGraph(null, []), TypeError);
  assert.throws(() => buildGraph({}, []), TypeError);
  assert.throws(() => buildGraph({ id: null }, []), TypeError);
});

test('buildGraph: valida entrada segments', () => {
  const doc = makeDoc();
  assert.throws(() => buildGraph(doc, null), TypeError);
  assert.throws(() => buildGraph(doc, 'no-array'), TypeError);
});

test('entityNodeId: estable y case-insensitive', () => {
  const id1 = entityNodeId('NASA');
  const id2 = entityNodeId('nasa');
  const id3 = entityNodeId('  NASA  ');
  assert.equal(id1, id2);
  assert.equal(id1, id3);
  assert.ok(id1.startsWith('entity:en:'));
});

test('conceptNodeId: estable y case-insensitive', () => {
  const id1 = conceptNodeId('Inteligencia Artificial');
  const id2 = conceptNodeId('inteligencia artificial');
  const id3 = conceptNodeId('  INTELIGENCIA ARTIFICIAL  ');
  assert.equal(id1, id2);
  assert.equal(id1, id3);
  assert.ok(id1.startsWith('concept:cn:'));
});

test('referenceNodeId: estable por URL', () => {
  const id1 = referenceNodeId('https://example.com/paper');
  const id2 = referenceNodeId('https://example.com/paper');
  const id3 = referenceNodeId('  https://example.com/paper  ');
  assert.equal(id1, id2);
  assert.equal(id1, id3);
  assert.ok(id1.startsWith('reference:rf:'));
});

test('assetNodeId: usa assetId directamente', () => {
  const id = assetNodeId('asset:img123');
  assert.equal(id, 'asset:asset:img123');
});

test('headingNodeId: estable por path completo', () => {
  const path1 = [{ blockId: 'h1', level: 1, title: 'Cap 1' }];
  const path2 = [{ blockId: 'h1', level: 1, title: 'Cap 1' }];
  const path3 = [{ blockId: 'h1', level: 1, title: 'Cap 1' }, { blockId: 'h2', level: 2, title: 'Sec 1.1' }];

  const id1 = headingNodeId('doc1', path1);
  const id2 = headingNodeId('doc1', path2);
  const id3 = headingNodeId('doc1', path3);

  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
  assert.ok(id1.startsWith('heading:doc1:'));
});

test('buildTocNodes: crea nodos heading con dataJson completo', () => {
  const h1 = makeHeading('h1', 1, 'Capítulo 1');
  const h2 = makeHeading('h2', 2, 'Sección 1.1');
  const segments = [
    makeSeg('seg1', 0, [h1, h2])
  ];

  const { headingNodes, headingMap } = buildTocNodes(segments, 'doc1');

  assert.equal(headingNodes.length, 2);
  assert.equal(headingMap.size, 2);

  const node1 = headingNodes[0];
  const data = JSON.parse(node1.dataJson);
  assert.equal(data.level, 1);
  assert.equal(data.title, 'Capítulo 1');
  assert.equal(data.blockId, 'h1');
  assert.equal(data.path.length, 1);

  const node2 = headingNodes[1];
  const data2 = JSON.parse(node2.dataJson);
  assert.equal(data2.level, 2);
  assert.equal(data2.title, 'Sección 1.1');
  assert.equal(data2.path.length, 2);
});

test('buildTocEdges: CHILD_OF y HAS_HEADING', () => {
  const h1 = makeHeading('h1', 1, 'Cap 1');
  const h2 = makeHeading('h2', 2, 'Sec 1.1');
  const h3 = makeHeading('h3', 1, 'Cap 2');
  const segments = [
    makeSeg('seg1', 0, [h1, h2]),
    makeSeg('seg2', 1, [h3])
  ];

  const { headingNodes, headingMap } = buildTocNodes(segments, 'doc1');
  const edges = buildTocEdges(headingMap, 'doc1');

  const childOf = edges.filter(e => e.type === 'CHILD_OF');
  assert.equal(childOf.length, 1);
  // CHILD_OF: child (h2) -> parent (h1)
  assert.equal(childOf[0].source, headingNodes[1].id);
  assert.equal(childOf[0].target, headingNodes[0].id);

  const hasHeading = edges.filter(e => e.type === 'HAS_HEADING');
  assert.equal(hasHeading.length, 2);
});

test('buildContainsEdges: heading hoja -> segmento', () => {
  const h1 = makeHeading('h1', 1, 'Cap 1');
  const h2 = makeHeading('h2', 2, 'Sec 1.1');
  const segments = [
    makeSeg('seg1', 0, [h1]),
    makeSeg('seg2', 1, [h1, h2])
  ];

  const { headingNodes, headingMap } = buildTocNodes(segments, 'doc1');
  const edges = buildContainsEdges(segments, headingMap);

  assert.equal(edges.length, 2);
  assert.equal(edges[0].type, 'CONTAINS');
  assert.equal(edges[0].target, 'segment:seg1');
  assert.equal(edges[1].target, 'segment:seg2');
});

test('buildEntityNodes: agrega count por menciones', () => {
  const segments = [
    makeSeg('seg1', 0, [], { entities: [{ name: 'Ent1', type: 'ORG', count: 2 }], concepts: [], links: [] }),
    makeSeg('seg2', 1, [], { entities: [{ name: 'Ent1', type: 'ORG', count: 3 }], concepts: [], links: [] })
  ];

  const { entityNodes, entityMap } = buildEntityNodes(segments);

  assert.equal(entityNodes.length, 1);
  const data = JSON.parse(entityNodes[0].dataJson);
  assert.equal(data.count, 5);
  assert.equal(entityMap.get(entityNodes[0].id).count, 5);
});

test('buildConceptNodes: cuenta ocurrencias', () => {
  const segments = [
    makeSeg('seg1', 0, [], { entities: [], concepts: ['A', 'B'], links: [] }),
    makeSeg('seg2', 1, [], { entities: [], concepts: ['A', 'C'], links: [] })
  ];

  const { conceptNodes, conceptMap } = buildConceptNodes(segments);

  assert.equal(conceptNodes.length, 3);
  const aNode = conceptNodes.find(n => JSON.parse(n.dataJson).name === 'A');
  assert.equal(JSON.parse(aNode.dataJson).count, 2);
});

test('buildReferenceNodes: dedup por URL, refKind=url', () => {
  const segments = [
    makeSeg('seg1', 0, [], { entities: [], concepts: [], links: [{ url: 'http://a.com', label: 'A', type: 'reference' }] }),
    makeSeg('seg2', 1, [], { entities: [], concepts: [], links: [{ url: 'http://a.com', label: 'A again', type: 'source' }] })
  ];

  const { referenceNodes, referenceMap } = buildReferenceNodes(segments);

  assert.equal(referenceNodes.length, 1);
  const data = JSON.parse(referenceNodes[0].dataJson);
  assert.equal(data.refKind, 'url');
  assert.equal(data.count, 2);
});

test('buildAssetNodes: desde document.assets', () => {
  const doc = makeDoc({
    assets: [
      { id: 'asset:img1', hash: 'h1', kind: 'image', mimeType: 'image/png', width: 100, height: 100, metadata: {}, extractedFrom: { page: 1, index: 0 }, ocr: null }
    ]
  });

  const { assetNodes, assetMap } = buildAssetNodes(doc);

  assert.equal(assetNodes.length, 1);
  assert.equal(assetMap.size, 1);
  const data = JSON.parse(assetNodes[0].dataJson);
  assert.equal(data.id, 'asset:img1');
  assert.equal(data.kind, 'image');
  assert.equal(data.mimeType, 'image/png');
});

test('buildEntityEdges: MENTIONS con type y count', () => {
  const segments = [
    makeSeg('seg1', 0, [], { entities: [{ name: 'Ent1', type: 'PERSON', count: 2 }], concepts: [], links: [] })
  ];
  const { entityNodes, entityMap } = buildEntityNodes(segments);
  const edges = buildEntityEdges(segments, entityMap);

  assert.equal(edges.length, 1);
  assert.equal(edges[0].type, 'MENTIONS');
  assert.equal(edges[0].source, 'segment:seg1');
  assert.equal(edges[0].target, entityNodes[0].id);
  const props = JSON.parse(edges[0].propsJson);
  assert.equal(props.type, 'PERSON');
  assert.equal(props.count, 2);
});

test('buildConceptEdges: ASSOCIATED_WITH', () => {
  const segments = [
    makeSeg('seg1', 0, [], { entities: [], concepts: ['Concepto1'], links: [] })
  ];
  const { conceptNodes, conceptMap } = buildConceptNodes(segments);
  const edges = buildConceptEdges(segments, conceptMap);

  assert.equal(edges.length, 1);
  assert.equal(edges[0].type, 'ASSOCIATED_WITH');
  assert.equal(edges[0].source, 'segment:seg1');
  assert.equal(edges[0].target, conceptNodes[0].id);
});

test('buildReferenceEdges: CITES con label y linkType', () => {
  const segments = [
    makeSeg('seg1', 0, [], { entities: [], concepts: [], links: [{ url: 'http://ref.com', label: 'Mi Paper', type: 'reference' }] })
  ];
  const { referenceNodes, referenceMap } = buildReferenceNodes(segments);
  const edges = buildReferenceEdges(segments, referenceMap);

  assert.equal(edges.length, 1);
  assert.equal(edges[0].type, 'CITES');
  const props = JSON.parse(edges[0].propsJson);
  assert.equal(props.label, 'Mi Paper');
  assert.equal(props.linkType, 'reference');
});

test('buildAssetEdges: HAS_ASSET y USED_IN', () => {
  const doc = makeDoc({
    assets: [
      { id: 'asset:img1', hash: 'h1', kind: 'image' }
    ]
  });
  const segments = [
    makeSeg('seg1', 0, [], null, [{ id: 'asset:img1', role: 'illustrates' }])
  ];
  const { assetNodes, assetMap } = buildAssetNodes(doc);
  const edges = buildAssetEdges(doc, segments, assetMap);

  const hasAsset = edges.filter(e => e.type === 'HAS_ASSET');
  assert.equal(hasAsset.length, 1);
  assert.equal(hasAsset[0].source, 'document:doc:test123');
  assert.equal(hasAsset[0].target, 'asset:asset:img1');

  const usedIn = edges.filter(e => e.type === 'USED_IN');
  assert.equal(usedIn.length, 1);
  assert.equal(usedIn[0].source, 'asset:asset:img1');
  assert.equal(usedIn[0].target, 'segment:seg1');
  const props = JSON.parse(usedIn[0].propsJson);
  assert.equal(props.role, 'illustrates');
});

test('buildNextPreviousEdges: ordena por order', () => {
  const segments = [
    makeSeg('seg3', 2),
    makeSeg('seg1', 0),
    makeSeg('seg2', 1)
  ];
  const edges = buildNextPreviousEdges(segments);

  const nextEdges = edges.filter(e => e.type === 'NEXT');
  assert.equal(nextEdges[0].source, 'segment:seg1');
  assert.equal(nextEdges[0].target, 'segment:seg2');
  assert.equal(nextEdges[1].source, 'segment:seg2');
  assert.equal(nextEdges[1].target, 'segment:seg3');

  const prevEdges = edges.filter(e => e.type === 'PREVIOUS');
  assert.equal(prevEdges[0].source, 'segment:seg2');
  assert.equal(prevEdges[0].target, 'segment:seg1');
});

test('buildDocumentSegmentEdges: HAS_SEGMENT', () => {
  const doc = makeDoc();
  const segments = [makeSeg('seg1', 0), makeSeg('seg2', 1)];
  const edges = buildDocumentSegmentEdges(doc, segments);

  assert.equal(edges.length, 2);
  assert.ok(edges.every(e => e.type === 'HAS_SEGMENT'));
  assert.equal(JSON.parse(edges[0].propsJson).order, 0);
  assert.equal(JSON.parse(edges[1].propsJson).order, 1);
});

test('buildSegmentNodes: incluye enrichment parseado', () => {
  const enrichment = { summary: 'Resumen', keywords: ['k1'], concepts: ['c1'], entities: [], language: 'es', tags: [], links: [] };
  const segments = [makeSeg('seg1', 0, [], enrichment)];
  const nodes = buildSegmentNodes(segments);

  assert.equal(nodes.length, 1);
  const data = JSON.parse(nodes[0].dataJson);
  assert.equal(data.enrichment.summary, 'Resumen');
  assert.deepEqual(data.enrichment.keywords, ['k1']);
});