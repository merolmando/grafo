'use strict';

const { createHash } = require('node:crypto');

const {
  buildTocNodes,
  buildTocEdges,
  buildContainsEdges
} = require('./toc');

const {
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
  buildSegmentNodes
} = require('./relations');

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function headingKey(path) {
  if (!Array.isArray(path)) return '';
  return path.map(h => `${h.blockId}:${h.level}:${h.title}`).join('|');
}

function normalizeName(name) {
  if (name == null) return '';
  return String(name).trim().toLowerCase();
}

function docIdOf(doc) {
  if (!doc || typeof doc !== 'object') return null;
  return doc.id != null ? String(doc.id) : null;
}

function buildGraph(document, segments) {
  let doc = document;
  let segs = segments;

  if (arguments.length === 1 && document && typeof document === 'object' && 'document' in document) {
    doc = document.document;
    segs = document.segments;
  }

  if (!doc || typeof doc !== 'object') {
    throw new TypeError('buildGraph: document es obligatorio');
  }
  if (!Array.isArray(segs)) {
    throw new TypeError('buildGraph: segments debe ser un array');
  }

  const docId = doc.id;
  if (!docId) {
    throw new TypeError('buildGraph: document.id es obligatorio');
  }

  const nodes = [];
  const edges = [];

  const docNode = {
    id: `document:${docId}`,
    kind: 'document',
    label: doc.metadata?.title || docId,
    data: {
      id: docId,
      title: doc.metadata?.title,
      format: doc.source?.format,
      hash: doc.source?.hash,
      pageCount: doc.metadata?.pageCount,
      sourcePath: doc.source?.path,
      sourceUrl: doc.source?.url,
      fetchedAt: doc.source?.fetchedAt,
      indexedAt: Date.now()
    },
    dataJson: JSON.stringify({
      id: docId,
      title: doc.metadata?.title,
      format: doc.source?.format,
      hash: doc.source?.hash,
      pageCount: doc.metadata?.pageCount,
      sourcePath: doc.source?.path,
      sourceUrl: doc.source?.url,
      fetchedAt: doc.source?.fetchedAt,
      indexedAt: Date.now()
    })
  };
  nodes.push(docNode);

  const segmentNodes = buildSegmentNodes(segs);
  nodes.push(...segmentNodes);

  const { entityNodes, entityMap } = buildEntityNodes(segs);
  nodes.push(...entityNodes);

  const { conceptNodes, conceptMap } = buildConceptNodes(segs);
  nodes.push(...conceptNodes);

  const { referenceNodes, referenceMap } = buildReferenceNodes(segs);
  nodes.push(...referenceNodes);

  const { assetNodes, assetMap } = buildAssetNodes(doc);
  nodes.push(...assetNodes);

  const { headingNodes, headingMap } = buildTocNodes(segs, docId);
  nodes.push(...headingNodes);

  edges.push(...buildDocumentSegmentEdges(doc, segs));
  edges.push(...buildEntityEdges(segs, entityMap));
  edges.push(...buildConceptEdges(segs, conceptMap));
  edges.push(...buildReferenceEdges(segs, referenceMap));
  edges.push(...buildAssetEdges(doc, segs, assetMap));
  edges.push(...buildNextPreviousEdges(segs));
  edges.push(...buildTocEdges(headingMap, docId));
  edges.push(...buildContainsEdges(segs, headingMap));

  const stats = {
    nodes: {
      total: nodes.length,
      documents: 1,
      segments: segmentNodes.length,
      headings: headingNodes.length,
      entities: entityNodes.length,
      concepts: conceptNodes.length,
      references: referenceNodes.length,
      assets: assetNodes.length
    },
    edges: {
      total: edges.length,
      hasSegment: segs.length,
      mentions: edges.filter(e => e.type === 'MENTIONS').length,
      associatedWith: edges.filter(e => e.type === 'ASSOCIATED_WITH').length,
      cites: edges.filter(e => e.type === 'CITES').length,
      hasAsset: edges.filter(e => e.type === 'HAS_ASSET').length,
      usedIn: edges.filter(e => e.type === 'USED_IN').length,
      next: edges.filter(e => e.type === 'NEXT').length,
      previous: edges.filter(e => e.type === 'PREVIOUS').length,
      hasHeading: edges.filter(e => e.type === 'HAS_HEADING').length,
      childOf: edges.filter(e => e.type === 'CHILD_OF').length,
      contains: edges.filter(e => e.type === 'CONTAINS').length
    }
  };

  return { nodes, edges, stats };
}

module.exports = {
  buildGraph,
  sha256,
  headingKey,
  normalizeName,
  docIdOf
};