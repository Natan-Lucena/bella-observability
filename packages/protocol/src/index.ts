/**
 * @packageDocumentation
 * Contrato de dados entre a biblioteca (`@bella-observability/core`) e o Bella Viewer.
 *
 * A lib produz um {@link IngestBatch}; o Viewer o recebe em `POST /v1/ingest` e o valida com
 * {@link IngestBatchSchema}. Os tipos são inferidos dos schemas Zod, então lib e Viewer nunca
 * divergem sobre o formato.
 *
 * A lib deve importar daqui **só tipos** (`import type`), para não levar o Zod para o bundle.
 */

export * from "./constants.js";
export * from "./primitives.js";
export * from "./logs.js";
export * from "./traces.js";
export * from "./metrics.js";
export * from "./ingest.js";
