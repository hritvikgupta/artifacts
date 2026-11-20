// From Sim (github.com/simstudioai/sim, apps/sim/tools/pinecone/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import { deleteVectorsTool } from './delete_vectors.ts'
import { describeIndexTool } from './describe_index.ts'
import { describeIndexStatsTool } from './describe_index_stats.ts'
import { fetchTool } from './fetch.ts'
import { generateEmbeddingsTool } from './generate_embeddings.ts'
import { listIndexesTool } from './list_indexes.ts'
import { listVectorIdsTool } from './list_vector_ids.ts'
import { searchTextTool } from './search_text.ts'
import { searchVectorTool } from './search_vector.ts'
import { updateVectorTool } from './update_vector.ts'
import { upsertTextTool } from './upsert_text.ts'

export const pineconeDeleteVectorsTool = deleteVectorsTool
export const pineconeDescribeIndexTool = describeIndexTool
export const pineconeDescribeIndexStatsTool = describeIndexStatsTool
export const pineconeFetchTool = fetchTool
export const pineconeGenerateEmbeddingsTool = generateEmbeddingsTool
export const pineconeListIndexesTool = listIndexesTool
export const pineconeListVectorIdsTool = listVectorIdsTool
export const pineconeSearchTextTool = searchTextTool
export const pineconeSearchVectorTool = searchVectorTool
export const pineconeUpdateVectorTool = updateVectorTool
export const pineconeUpsertTextTool = upsertTextTool
