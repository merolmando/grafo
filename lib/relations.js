'use strict';

function entityNodeId(name) {
  const normalized = String(name).trim().toLowerCase();
  return `entity:en:${normalized}`;
}

function conceptNodeId(name) {
  const normalized = String(name).trim().toLowerCase();
  return `concept:cn:${normalized}`;
}

function referenceNodeId(ref) {
  const normalized = String(ref).trim().toLowerCase();
  return `reference:rf:${normalized}`;
}

function assetNodeId(assetId) {
  return `asset:${assetId}`;
}

function parseEnrichment(seg) {
  if (seg.enrichment) return seg.enrichment;
  if (seg.enrichmentJson) return JSON.parse(seg.enrichmentJson);
  return null;
}

function buildEntityNodes(segments) {
  const entityMap = new Map();
  const entityNodes = [];

  for (const seg of segments) {
    const enrichment = parseEnrichment(seg);
    if (!enrichment || !Array.isArray(enrichment.entities)) continue;

    for (const entity of enrichment.entities) {
      const id = entityNodeId(entity.name);
      if (!entityMap.has(id)) {
        entityMap.set(id, { name: entity.name, type: entity.type, count: 0 });
      }
      const info = entityMap.get(id);
      info.count += entity.count || 1;
    }
  }

  for (const [id, info] of entityMap) {
    const data = {
      name: info.name,
      type: info.type,
      count: info.count
    };
    entityNodes.push({
      id,
      kind: 'entity',
      label: info.name,
      data,
      dataJson: JSON.stringify(data)
    });
  }

  return { entityNodes, entityMap };
}

function buildConceptNodes(segments) {
  const conceptMap = new Map();
  const conceptNodes = [];

  for (const seg of segments) {
    const enrichment = parseEnrichment(seg);
    if (!enrichment || !Array.isArray(enrichment.concepts)) continue;

    for (const concept of enrichment.concepts) {
      const id = conceptNodeId(concept);
      if (!conceptMap.has(id)) {
        conceptMap.set(id, { name: concept, count: 0 });
      }
      conceptMap.get(id).count += 1;
    }
  }

  for (const [id, info] of conceptMap) {
    const data = {
      name: info.name,
      count: info.count
    };
    conceptNodes.push({
      id,
      kind: 'concept',
      label: info.name,
      data,
      dataJson: JSON.stringify(data)
    });
  }

  return { conceptNodes, conceptMap };
}

function buildReferenceNodes(segments) {
  const referenceMap = new Map();
  const referenceNodes = [];

  for (const seg of segments) {
    const enrichment = parseEnrichment(seg);
    if (!enrichment || !Array.isArray(enrichment.links)) continue;

    for (const link of enrichment.links) {
      if (!link.url) continue;
      const id = referenceNodeId(link.url);
      if (!referenceMap.has(id)) {
        referenceMap.set(id, {
          url: link.url,
          label: link.label || link.url,
          refKind: 'url',
          count: 0
        });
      }
      referenceMap.get(id).count += 1;
    }
  }

  for (const [id, info] of referenceMap) {
    const data = {
      url: info.url,
      label: info.label,
      refKind: info.refKind,
      count: info.count
    };
    referenceNodes.push({
      id,
      kind: 'reference',
      label: info.label,
      data,
      dataJson: JSON.stringify(data)
    });
  }

  return { referenceNodes, referenceMap };
}

function buildAssetNodes(document) {
  const assetNodes = [];
  const assetMap = new Map();

  if (!document.assets || !Array.isArray(document.assets)) {
    return { assetNodes, assetMap };
  }

  for (const asset of document.assets) {
    const id = assetNodeId(asset.id);
    assetMap.set(id, asset);
    const data = {
      id: asset.id,
      hash: asset.hash,
      kind: asset.kind,
      mimeType: asset.mimeType,
      width: asset.width,
      height: asset.height,
      metadata: asset.metadata,
      extractedFrom: asset.extractedFrom,
      ocr: asset.ocr
    };
    assetNodes.push({
      id,
      kind: 'asset',
      label: asset.id,
      data,
      dataJson: JSON.stringify(data)
    });
  }

  return { assetNodes, assetMap };
}

function buildEntityEdges(segments, entityMap) {
  const edges = [];
  const seen = new Set();

  for (const seg of segments) {
    const enrichment = parseEnrichment(seg);
    if (!enrichment || !Array.isArray(enrichment.entities)) continue;

    for (const entity of enrichment.entities) {
      const entityId = entityNodeId(entity.name);
      const segId = `segment:${seg.id}`;
      const key = `${segId}:${entityId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const props = {
        type: entity.type,
        count: entity.count || 1
      };
      edges.push({
        source: segId,
        target: entityId,
        type: 'MENTIONS',
        props,
        propsJson: JSON.stringify(props)
      });
    }
  }

  return edges;
}

function buildConceptEdges(segments, conceptMap) {
  const edges = [];
  const seen = new Set();

  for (const seg of segments) {
    const enrichment = parseEnrichment(seg);
    if (!enrichment || !Array.isArray(enrichment.concepts)) continue;

    for (const concept of enrichment.concepts) {
      const conceptId = conceptNodeId(concept);
      const segId = `segment:${seg.id}`;
      const key = `${segId}:${conceptId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const props = {};
      edges.push({
        source: segId,
        target: conceptId,
        type: 'ASSOCIATED_WITH',
        props,
        propsJson: JSON.stringify(props)
      });
    }
  }

  return edges;
}

function buildReferenceEdges(segments, referenceMap) {
  const edges = [];
  const seen = new Set();

  for (const seg of segments) {
    const enrichment = parseEnrichment(seg);
    if (!enrichment || !Array.isArray(enrichment.links)) continue;

    for (const link of enrichment.links) {
      if (!link.url) continue;
      const refId = referenceNodeId(link.url);
      const segId = `segment:${seg.id}`;
      const key = `${segId}:${refId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const props = {
        label: link.label || link.url,
        linkType: link.type || 'reference'
      };
      edges.push({
        source: segId,
        target: refId,
        type: 'CITES',
        props,
        propsJson: JSON.stringify(props)
      });
    }
  }

  return edges;
}

function buildAssetEdges(document, segments, assetMap) {
  const edges = [];
  const docId = document.id;
  const docNodeId = `document:${docId}`;

  for (const [assetNodeId, asset] of assetMap) {
    const props = { role: 'property' };
    edges.push({
      source: docNodeId,
      target: assetNodeId,
      type: 'HAS_ASSET',
      props,
      propsJson: JSON.stringify(props)
    });
  }

  for (const seg of segments) {
    if (!seg.assets || !Array.isArray(seg.assets)) continue;
    const segNodeId = `segment:${seg.id}`;

    for (const assetRef of seg.assets) {
      const assetNodeIdVal = assetNodeId(assetRef.id);
      if (!assetMap.has(assetNodeIdVal)) continue;

      const props = { role: assetRef.role || 'inline' };
      edges.push({
        source: assetNodeIdVal,
        target: segNodeId,
        type: 'USED_IN',
        props,
        propsJson: JSON.stringify(props)
      });
    }
  }

  return edges;
}

function buildNextPreviousEdges(segments) {
  const edges = [];
  const sorted = [...segments].sort((a, b) => (a.order || 0) - (b.order || 0));

  for (let i = 0; i < sorted.length - 1; i++) {
    const current = `segment:${sorted[i].id}`;
    const next = `segment:${sorted[i + 1].id}`;

    const props = {};
    edges.push({
      source: current,
      target: next,
      type: 'NEXT',
      props,
      propsJson: JSON.stringify(props)
    });

    edges.push({
      source: next,
      target: current,
      type: 'PREVIOUS',
      props,
      propsJson: JSON.stringify(props)
    });
  }

  return edges;
}

function buildDocumentSegmentEdges(document, segments) {
  const edges = [];
  const docNodeId = `document:${document.id}`;

  for (const seg of segments) {
    const props = { order: seg.order, type: seg.type };
    edges.push({
      source: docNodeId,
      target: `segment:${seg.id}`,
      type: 'HAS_SEGMENT',
      props,
      propsJson: JSON.stringify(props)
    });
  }

  return edges;
}

function buildSegmentNodes(segments) {
  return segments.map(seg => {
    const enrichment = parseEnrichment(seg);
    const data = {
      docId: seg.docId,
      order: seg.order,
      type: seg.type,
      cohesion: seg.cohesion,
      splitReason: seg.splitReason,
      tokens: seg.size?.tokens || 0,
      pageRange: seg.pageRange,
      headingPath: seg.headingPath,
      assets: seg.assets,
      enrichment
    };
    return {
      id: `segment:${seg.id}`,
      kind: 'segment',
      label: `Segment ${seg.order}`,
      data,
      dataJson: JSON.stringify(data)
    };
  });
}

module.exports = {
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
};