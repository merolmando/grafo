'use strict';

const { buildGraph, sha256, headingKey, normalizeName, docIdOf } = require('./lib/build');
const {
  buildTocNodes,
  buildTocEdges,
  buildContainsEdges,
  headingNodeId
} = require('./lib/toc');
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
  buildSegmentNodes,
  entityNodeId,
  conceptNodeId,
  referenceNodeId,
  assetNodeId
} = require('./lib/relations');

module.exports = {
  buildGraph,
  buildTocNodes,
  buildTocEdges,
  buildContainsEdges,
  headingNodeId,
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
  sha256,
  headingKey,
  normalizeName,
  docIdOf
};