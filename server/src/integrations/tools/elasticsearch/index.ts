// From Sim (github.com/simstudioai/sim, apps/sim/tools/elasticsearch/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
// Elasticsearch tools exports
import { bulkTool } from './bulk.ts'
import { clusterHealthTool } from './cluster_health.ts'
import { clusterStatsTool } from './cluster_stats.ts'
import { countTool } from './count.ts'
import { createIndexTool } from './create_index.ts'
import { deleteDocumentTool } from './delete_document.ts'
import { deleteIndexTool } from './delete_index.ts'
import { getDocumentTool } from './get_document.ts'
import { getIndexTool } from './get_index.ts'
import { indexDocumentTool } from './index_document.ts'
import { listIndicesTool } from './list_indices.ts'
import { searchTool } from './search.ts'
import { updateDocumentTool } from './update_document.ts'

// Export individual tools with elasticsearch prefix
export const elasticsearchSearchTool = searchTool
export const elasticsearchIndexDocumentTool = indexDocumentTool
export const elasticsearchGetDocumentTool = getDocumentTool
export const elasticsearchUpdateDocumentTool = updateDocumentTool
export const elasticsearchDeleteDocumentTool = deleteDocumentTool
export const elasticsearchBulkTool = bulkTool
export const elasticsearchCountTool = countTool
export const elasticsearchCreateIndexTool = createIndexTool
export const elasticsearchDeleteIndexTool = deleteIndexTool
export const elasticsearchGetIndexTool = getIndexTool
export const elasticsearchListIndicesTool = listIndicesTool
export const elasticsearchClusterHealthTool = clusterHealthTool
export const elasticsearchClusterStatsTool = clusterStatsTool
