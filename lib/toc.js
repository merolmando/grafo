'use strict';

const { createHash } = require('node:crypto');

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function headingNodeId(docId, headingPath) {
  const pathStr = headingPath.map(h => `${h.blockId}:${h.level}:${h.title}`).join('|');
  return `heading:${docId}:${sha256(pathStr).slice(0, 32)}`;
}

function buildTocNodes(segments, docId) {
  const headingMap = new Map();
  const headingNodes = [];

  for (const seg of segments) {
    const path = seg.headingPath || [];
    for (let i = 0; i < path.length; i++) {
      const heading = path[i];
      const key = `${heading.blockId}:${heading.level}:${heading.title}`;
      if (!headingMap.has(key)) {
        const id = headingNodeId(docId, path.slice(0, i + 1));
        const data = {
          docId,
          level: heading.level,
          title: heading.title,
          blockId: heading.blockId,
          path: path.slice(0, i + 1).map(h => ({ level: h.level, title: h.title, blockId: h.blockId }))
        };
        const node = {
          id,
          kind: 'heading',
          label: heading.title,
          data,
          dataJson: JSON.stringify(data)
        };
        headingMap.set(key, { id, level: heading.level, parentKey: i > 0 ? `${path[i - 1].blockId}:${path[i - 1].level}:${path[i - 1].title}` : null });
        headingNodes.push(node);
      }
    }
  }

  return { headingNodes, headingMap };
}

function buildTocEdges(headingMap, docId) {
  const edges = [];

  for (const [key, info] of headingMap) {
    if (info.parentKey) {
      const parent = headingMap.get(info.parentKey);
      if (parent) {
        const props = { docId };
        edges.push({
          source: info.id,
          target: parent.id,
          type: 'CHILD_OF',
          props,
          propsJson: JSON.stringify(props)
        });
      }
    } else {
      const props = { docId, level: info.level };
      edges.push({
        source: `document:${docId}`,
        target: info.id,
        type: 'HAS_HEADING',
        props,
        propsJson: JSON.stringify(props)
      });
    }
  }

  return edges;
}

function buildContainsEdges(segments, headingMap) {
  const edges = [];

  for (const seg of segments) {
    const path = seg.headingPath || [];
    if (path.length > 0) {
      const lastHeading = path[path.length - 1];
      const key = `${lastHeading.blockId}:${lastHeading.level}:${lastHeading.title}`;
      const headingInfo = headingMap.get(key);
      if (headingInfo) {
        const props = { docId: seg.docId };
        edges.push({
          source: headingInfo.id,
          target: `segment:${seg.id}`,
          type: 'CONTAINS',
          props,
          propsJson: JSON.stringify(props)
        });
      }
    }
  }

  return edges;
}

module.exports = {
  buildTocNodes,
  buildTocEdges,
  buildContainsEdges,
  headingNodeId
};