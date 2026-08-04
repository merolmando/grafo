'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildGraph, headingKey, sha256, normalizeName, docIdOf } = require('../lib/build');

function makeDoc(overrides = {}) {
  return {
    id: 'doc1',
    source: { format: 'md', hash: 'abc' },
    metadata: { title: 'Doc Uno', pageCount: 2, readingOrder: ['b1'] },
    assets: [{ id: 'asset1', hash: 'h1', kind: 'image', mimeType: 'image/png' }],
    relations: [],
    ...overrides
  };
}

function makeSeg(id, overrides = {}) {
  return {
    id,
    docId: 'doc1',
    order: 0,
    type: 'content',
    headingPath: [],
    assets: [],
    enrichment: { summary: null, keywords: [], concepts: [], entities: [], language: null, tags: [], links: [] },
    blocks: [],
    size: { chars: 100, words: 20, tokens: 20 },
    cohesion: 1,
    splitReason: 'start',
    ...overrides
  };
}

test('buildGraph: documento mínimo sin headings', () => {
  const doc = makeDoc({ assets: [] }); // sin assets para aislar
  const segs = [makeSeg('doc1:seg:0')];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  assert.equal(nodes.length, 2); // document + segment
  assert.equal(edges.length, 1); // HAS_SEGMENT
  assert.ok(nodes.find((n) => n.id === 'document:doc1' && n.kind === 'document'));
  assert.ok(nodes.find((n) => n.id === 'segment:doc1:seg:0' && n.kind === 'segment'));
  assert.ok(edges.find((e) => e.type === 'HAS_SEGMENT'));
});

test('buildGraph: NEXT y PREVIOUS en orden de lectura', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', { order: 0 }),
    makeSeg('doc1:seg:1', { order: 1 }),
    makeSeg('doc1:seg:2', { order: 2 })
  ];
  const { edges } = buildGraph({ document: doc, segments: segs });

  const next = edges.filter((e) => e.type === 'NEXT');
  const prev = edges.filter((e) => e.type === 'PREVIOUS');
  assert.equal(next.length, 2);
  assert.equal(prev.length, 2);
  assert.equal(next[0].source, 'segment:doc1:seg:0');
  assert.equal(next[0].target, 'segment:doc1:seg:1');
  assert.equal(next[1].source, 'segment:doc1:seg:1');
  assert.equal(next[1].target, 'segment:doc1:seg:2');
  assert.equal(prev[0].source, 'segment:doc1:seg:1');
  assert.equal(prev[0].target, 'segment:doc1:seg:0');
});

test('buildGraph: headingPath simple → HAS_HEADING + CHILD_OF + CONTAINS', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', {
      order: 0,
      headingPath: [{ blockId: 'b1', level: 1, title: 'Capítulo 1' }]
    })
  ];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  const hNode = nodes.find((n) => n.kind === 'heading');
  assert.ok(hNode, 'debe existir nodo heading');
  assert.equal(hNode.label, 'Capítulo 1');
  assert.equal(hNode.data.level, 1);
  assert.ok(edges.find((e) => e.type === 'HAS_HEADING' && e.source === 'document:doc1' && e.target === hNode.id));
  assert.ok(edges.find((e) => e.type === 'CONTAINS' && e.source === hNode.id && e.target === 'segment:doc1:seg:0'));
  assert.equal(edges.filter((e) => e.type === 'CHILD_OF').length, 0);
});

test('buildGraph: headingPath anidado nivel 1 → 2 → CHILD_OF', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', {
      order: 0,
      headingPath: [
        { blockId: 'h1', level: 1, title: 'Capítulo 1' },
        { blockId: 'h2', level: 2, title: 'Sección 1.1' }
      ]
    })
  ];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  const headings = nodes.filter((n) => n.kind === 'heading');
  assert.equal(headings.length, 2);
  const h1 = headings.find((h) => h.data.level === 1);
  const h2 = headings.find((h) => h.data.level === 2);
  assert.ok(h1 && h2);

  assert.ok(edges.find((e) => e.type === 'HAS_HEADING' && e.source === 'document:doc1' && e.target === h1.id));
  assert.ok(edges.find((e) => e.type === 'CHILD_OF' && e.source === h2.id && e.target === h1.id));
  assert.ok(edges.find((e) => e.type === 'CONTAINS' && e.source === h2.id && e.target === 'segment:doc1:seg:0'));
});

test('buildGraph: hermanos mismo nivel → ambos CHILD_OF del mismo padre', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', {
      order: 0,
      headingPath: [
        { blockId: 'h1', level: 1, title: 'Capítulo 1' },
        { blockId: 'h2a', level: 2, title: 'Sección 1.1' }
      ]
    }),
    makeSeg('doc1:seg:1', {
      order: 1,
      headingPath: [
        { blockId: 'h1', level: 1, title: 'Capítulo 1' },
        { blockId: 'h2b', level: 2, title: 'Sección 1.2' }
      ]
    })
  ];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  const h1 = nodes.find((n) => n.kind === 'heading' && n.data.level === 1);
  const children = nodes.filter((n) => n.kind === 'heading' && n.data.level === 2);
  assert.equal(children.length, 2);
  for (const child of children) {
    assert.ok(edges.find((e) => e.type === 'CHILD_OF' && e.source === child.id && e.target === h1.id));
  }
  assert.ok(edges.find((e) => e.type === 'CONTAINS' && e.source === children[0].id && e.target === 'segment:doc1:seg:0'));
  assert.ok(edges.find((e) => e.type === 'CONTAINS' && e.source === children[1].id && e.target === 'segment:doc1:seg:1'));
});

test('buildGraph: assets → HAS_ASSET + USED_IN', () => {
  const doc = makeDoc({ assets: [{ id: 'img1', kind: 'figure', mimeType: 'image/png' }] });
  const segs = [
    makeSeg('doc1:seg:0', { assets: [{ id: 'img1', role: 'illustrates' }] })
  ];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  assert.ok(nodes.find((n) => n.id === 'asset:img1' && n.kind === 'asset' && n.data.kind === 'figure'));
  assert.ok(edges.find((e) => e.type === 'HAS_ASSET' && e.source === 'document:doc1' && e.target === 'asset:img1'));
  assert.ok(edges.find((e) => e.type === 'USED_IN' && e.source === 'asset:img1' && e.target === 'segment:doc1:seg:0' && e.props.role === 'illustrates'));
});

test('buildGraph: entity MENTIONS global dedup', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', {
      enrichment: { entities: [{ name: 'Ada Lovelace', type: 'PERSON', count: 2 }], concepts: [], links: [] }
    }),
    makeSeg('doc1:seg:1', {
      enrichment: { entities: [{ name: 'Ada Lovelace', type: 'PERSON', count: 1 }], concepts: [], links: [] }
    })
  ];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  const entity = nodes.find((n) => n.id === 'entity:en:ada lovelace');
  assert.ok(entity, 'entidad global dedup');
  assert.equal(entity.kind, 'entity');
  assert.equal(entity.data.type, 'PERSON');
  const mentions = edges.filter((e) => e.type === 'MENTIONS' && e.target === 'entity:en:ada lovelace');
  assert.equal(mentions.length, 2);
  assert.equal(mentions[0].props.count, 2);
  assert.equal(mentions[1].props.count, 1);
});

test('buildGraph: concept ASSOCIATED_WITH global dedup', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', { enrichment: { concepts: ['programación'], entities: [], links: [] } }),
    makeSeg('doc1:seg:1', { enrichment: { concepts: ['programación', 'ia'], entities: [], links: [] } })
  ];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  const concept = nodes.find((n) => n.id === 'concept:cn:programación');
  assert.ok(concept);
  assert.equal(concept.kind, 'concept');
  const assoc = edges.filter((e) => e.type === 'ASSOCIATED_WITH' && e.target === 'concept:cn:programación');
  assert.equal(assoc.length, 2);
});

test('buildGraph: reference CITES global dedup (v1 solo url)', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', {
      enrichment: { links: [{ url: 'https://ejemplo.com', label: 'Ejemplo', type: 'reference' }], entities: [], concepts: [] }
    }),
    makeSeg('doc1:seg:1', {
      enrichment: { links: [{ url: 'https://ejemplo.com', label: 'Otro', type: 'source' }], entities: [], concepts: [] }
    })
  ];
  const { nodes, edges } = buildGraph({ document: doc, segments: segs });

  const ref = nodes.find((n) => n.id === 'reference:rf:https://ejemplo.com');
  assert.ok(ref);
  assert.equal(ref.kind, 'reference');
  assert.equal(ref.data.refKind, 'url');
  assert.equal(ref.data.url, 'https://ejemplo.com');
  const cites = edges.filter((e) => e.type === 'CITES' && e.target === ref.id);
  assert.equal(cites.length, 2);
  assert.equal(cites[0].props.linkType, 'reference');
  assert.equal(cites[1].props.linkType, 'source');
});

test('buildGraph: idempotencia (misma entrada → misma salida determinista)', () => {
  const doc = makeDoc();
  const segs = [
    makeSeg('doc1:seg:0', {
      headingPath: [{ blockId: 'h1', level: 1, title: 'Cap 1' }],
      enrichment: { entities: [{ name: 'Test', type: 'TECH', count: 1 }], concepts: ['concepto'], links: [] }
    })
  ];
  const g1 = buildGraph({ document: doc, segments: segs });
  const g2 = buildGraph({ document: doc, segments: segs });
  assert.equal(JSON.stringify(g1), JSON.stringify(g2));
});

test('buildGraph: valida document.id obligatorio', () => {
  const doc = { ...makeDoc(), id: null };
  const segs = [makeSeg('doc1:seg:0')];
  assert.throws(() => buildGraph({ document: doc, segments: segs }), { message: /document.id es obligatorio/ });
});

test('buildGraph: valida segments array', () => {
  const doc = makeDoc();
  assert.throws(() => buildGraph({ document: doc, segments: null }), { message: /segments debe ser un array/ });
});

test('buildGraph: headingKey estable por contenido', () => {
  const p1 = [{ level: 1, title: 'A' }, { level: 2, title: 'B' }];
  const p2 = [{ level: 1, title: 'A' }, { level: 2, title: 'B' }];
  assert.equal(headingKey(p1), headingKey(p2));
  const p3 = [{ level: 1, title: 'A' }, { level: 2, title: 'C' }];
  assert.notEqual(headingKey(p1), headingKey(p3));
});

test('normalizeName: trim y lowercase', () => {
  assert.equal(normalizeName('  Ada Lovelace  '), 'ada lovelace');
  assert.equal(normalizeName(''), '');
  assert.equal(normalizeName(null), '');
});

test('docIdOf: extrae id del documento', () => {
  assert.equal(docIdOf({ id: 'doc123' }), 'doc123');
  assert.equal(docIdOf({ id: 42 }), '42');
  assert.equal(docIdOf({}), null);
  assert.equal(docIdOf(null), null);
});