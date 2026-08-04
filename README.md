# @memoria/grafo

Convierte `{ document, segments }` en un **KnowledgeGraph** plano (nodos y aristas) para `@memoria/indexador`. Módulo puro, sin estado, sin I/O.

## Instalación

```bash
npm install @memoria/grafo
```

## API

```js
const {
  buildGraph,           // entrada principal
  // TOC
  buildTocNodes,
  buildTocEdges,
  buildContainsEdges,
  headingNodeId,
  // Relaciones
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
  // IDs estables
  entityNodeId,
  conceptNodeId,
  referenceNodeId,
  assetNodeId,
  // Utilidades
  sha256,
  headingKey,
  normalizeName,
  docIdOf
} = require('@memoria/grafo');
```

### Entrada Principal

```js
const { document, segments } = ...; // de @memoria/ingestor + @memoria/segmentador + @memoria/enriquecedor
const graph = buildGraph({ document, segments });
// o: buildGraph(document, segments)
```

**Retorna:**
```js
{
  nodes: [ { id, kind, label, data, dataJson }, ... ],
  edges: [ { source, target, type, props, propsJson }, ... ],
  stats: {
    nodes: { total, documents, segments, headings, entities, concepts, references, assets },
    edges: { total, hasSegment, mentions, associatedWith, cites, hasAsset, usedIn, next, previous, hasHeading, childOf, contains }
  }
}
```

## Modelo de Grafo (KnowledgeGraph)

### Nodos — id estable por contenido

| Kind | ID pattern | Deduplicación | Data |
|------|------------|---------------|------|
| document | `document:<docId>` | por docId | `{id, title, format, hash, pageCount, sourcePath, sourceUrl, fetchedAt, indexedAt}` |
| segment | `segment:<segId>` | por segId | `{docId, order, type, cohesion, splitReason, tokens, pageRange, headingPath, assets, enrichment}` |
| heading | `heading:<docId>:<sha256(path)>` | por headingPath completo | `{docId, level, title, blockId, path: [...]}` |
| entity | `entity:en:<name-lower>` | **global**, case-insensitive | `{name, type, count}` |
| concept | `concept:cn:<name-lower>` | **global**, case-insensitive | `{name, count}` |
| reference | `reference:rf:<ref-lower>` | **global** por URL (v1: `refKind='url'`) | `{url, label, refKind, count}` |
| asset | `asset:<assetId>` | por assetId del documento | `{id, hash, kind, mimeType, width, height, metadata, extractedFrom, ocr}` |

### Aristas — `{ source, target, type, props }`

| Tipo | Origen → Destino | Props | Descripción |
|------|------------------|-------|-------------|
| `HAS_SEGMENT` | document → segment | `{order, type}` | Documento contiene segmento |
| `NEXT` / `PREVIOUS` | segment ↔ segment | `{}` | Orden de lectura (ambas direcciones) |
| `HAS_HEADING` | document → heading (nivel 1) | `{level}` | Raíces del TOC |
| `CHILD_OF` | heading → heading (padre) | `{docId}` | Jerarquía TOC (nivel n → n-1) |
| `CONTAINS` | heading (hoja) → segment | `{docId}` | Segmento bajo heading final |
| `HAS_ASSET` | document → asset | `{role: 'property'}` | Asset vive en el documento |
| `USED_IN` | asset → segment | `{role: 'inline'\|'illustrates'\|...}` | Asset usado en N segmentos |
| `MENTIONS` | segment → entity | `{type, count}` | Del enrichment.entities |
| `ASSOCIATED_WITH` | segment → concept | `{}` | Del enrichment.concepts |
| `CITES` | segment → reference | `{label, linkType}` | Del enrichment.links |

## TOC Jerárquico

- Un nodo `heading` por **entrada única** de `headingPath` (dedup por `blockId:level:title`)
- `CHILD_OF` conecta nivel n → n-1
- `HAS_HEADING` del documento a headings nivel 1
- `CONTAINS` del heading **hoja** (último del path) al segmento

## Deduplicación Global

- **Entities**: `entity:en:<lowercase-name>` — `"NASA"`, `"nasa"`, `"  NASA  "` → mismo nodo
- **Concepts**: `concept:cn:<lowercase-name>` — `"IA"`, `"ia"` → mismo nodo
- **References**: `reference:rf:<lowercase-url>` — por URL, `refKind='url'` en v1
- **Assets**: `asset:<assetId>` — por documento (no global)

## IDs Estables (Utilidades)

```js
entityNodeId('NASA')           // 'entity:en:nasa'
conceptNodeId('Inteligencia Artificial') // 'concept:cn:inteligencia artificial'
referenceNodeId('https://x.com')          // 'reference:rf:https://x.com'
assetNodeId('asset:img1')                // 'asset:asset:img1'
headingNodeId('doc1', [{blockId:'h1',level:1,title:'Cap 1'}]) // 'heading:doc1:<sha256>'
sha256('data')                          // 'hash...'
headingKey([{blockId:'h1',level:1,title:'A'}]) // 'h1:1:A'
normalizeName('  Ada  ')                // 'ada'
docIdOf({id: 'doc1'})                   // 'doc1'
```

## Integración con @memoria/indexador

```js
const { open, persist } = require('@memoria/indexador');
const { buildGraph } = require('@memoria/grafo');

const db = open({ vector: { mode: 'bruteforce' } });
const graph = buildGraph({ document, segments: enrichedSegments });

persist(db, {
  document,
  segments: enrichedSegments,
  embeddings: [...],           // de @memoria/embededor
  graph                        // KnowledgeGraph listo
});
```

## Tests

```bash
npm test
```

Cubren:
- `buildGraph` completo (document, segments, TOC, entities, concepts, references, assets, NEXT/PREVIOUS)
- Cada builder individual (nodes + edges)
- IDs estables y deduplicación
- Validaciones de entrada
- Idempotencia (misma entrada → JSON idéntico)

## Licencia

UNLICENSED