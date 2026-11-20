---
name: Amazon DynamoDB
source: Sim's guide page (github.com/simstudioai/sim, apps/docs/content/docs/integrations/dynamodb.mdx, commit 50dd74c0, Apache-2.0)
---

# Amazon DynamoDB

In Artifacts the person connects AWS once in Tool kit (access key, secret key, region; saved encrypted and never shown to you), and every AWS service (S3, DynamoDB, RDS, Athena, SQS, SES, Lambda, CloudWatch, Textract) uses that sign-in. Run a tool with `integration_run` and its id (the `### <Tool>` headings below, as `dynamodb_…` ids that `integration_list` names); `integration_tool_schemas` gives its input. Where this page speaks of a block, Sim's workflow editor, the same tools are yours. The connection's own fields (keys, host, login) are filled for you: leave them out.

[Amazon DynamoDB](https://aws.amazon.com/dynamodb/) stores items in tables identified by primary keys. Use Get to read an item, Put to insert or replace one, Update to change attributes, and Delete to remove it. Query a table or index by key conditions; use Scan when you need to inspect items across the table. The integration also reads table metadata and signs in with a saved [AWS credential](/integrations/aws-credentials).

## What it does

Supports Get, Put, Query, Scan, Update, Delete, and Introspect operations on DynamoDB tables.

## Tools

### DynamoDB Get

Get an item from a DynamoDB table by primary key

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `region` | string | Yes | AWS region \(e.g., us-east-1\) |
| `tableName` | string | Yes | DynamoDB table name \(e.g., "Users", "Orders"\) |
| `key` | json | Yes | Primary key of the item to retrieve \(e.g., \{"pk": "USER#123"\} or \{"pk": "ORDER#456", "sk": "ITEM#789"\}\) |
| `consistentRead` | boolean | No | Use strongly consistent read |
| `projectionExpression` | string | No | Attributes to retrieve \(e.g., "pk, #name, email"\). Returns all attributes if omitted |
| `expressionAttributeNames` | json | No | Attribute name mappings for reserved words used in projectionExpression \(e.g., \{"#name": "name"\}\) |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `item` | json | Retrieved item |

### DynamoDB Put

Put an item into a DynamoDB table

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `region` | string | Yes | AWS region \(e.g., us-east-1\) |
| `tableName` | string | Yes | DynamoDB table name \(e.g., "Users", "Orders"\) |
| `item` | json | Yes | Item to put into the table \(e.g., \{"pk": "USER#123", "name": "John", "email": "john@example.com"\}\) |
| `conditionExpression` | string | No | Condition that must be met for the put to succeed \(e.g., "attribute_not_exists\(pk\)" to prevent overwrites\) |
| `expressionAttributeNames` | json | No | Attribute name mappings for reserved words used in conditionExpression \(e.g., \{"#name": "name"\}\) |
| `expressionAttributeValues` | json | No | Expression attribute values used in conditionExpression \(e.g., \{":expected": "value"\}\) |
| `returnValues` | string | No | Set to "ALL_OLD" to return the item this put replaced as attributes \(default: "NONE"\) |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `item` | json | Created item |
| `attributes` | json | Item that was replaced, when returnValues is ALL_OLD \(null if no item existed\) |

### DynamoDB Query

Query items from a DynamoDB table using key conditions

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `region` | string | Yes | AWS region \(e.g., us-east-1\) |
| `tableName` | string | Yes | DynamoDB table name \(e.g., "Users", "Orders"\) |
| `keyConditionExpression` | string | Yes | Key condition expression \(e.g., "pk = :pk" or "pk = :pk AND sk BEGINS_WITH :prefix"\) |
| `filterExpression` | string | No | Filter expression for results \(e.g., "age &gt; :minAge AND #status = :status"\) |
| `expressionAttributeNames` | json | No | Attribute name mappings for reserved words \(e.g., \{"#status": "status"\}\) |
| `expressionAttributeValues` | json | No | Expression attribute values \(e.g., \{":pk": "USER#123", ":minAge": 18\}\) |
| `indexName` | string | No | Secondary index name to query \(e.g., "GSI1", "email-index"\) |
| `limit` | number | No | Maximum number of items to return \(e.g., 10, 50, 100\) |
| `exclusiveStartKey` | json | No | Pagination token from a previous query's lastEvaluatedKey to continue fetching results |
| `scanIndexForward` | boolean | No | Sort order for the sort key: true for ascending \(default\), false for descending |
| `projectionExpression` | string | No | Attributes to retrieve \(e.g., "pk, sk, #name, email"\) |
| `consistentRead` | boolean | No | Use a strongly consistent read \(default: false\). Not supported on global secondary indexes |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `items` | array | Array of items returned |
| `count` | number | Number of items returned |
| `scannedCount` | number | Number of items evaluated before the filter expression was applied |
| `lastEvaluatedKey` | json | Pagination token to pass as exclusiveStartKey to fetch the next page of results |

### DynamoDB Scan

Scan all items in a DynamoDB table

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `region` | string | Yes | AWS region \(e.g., us-east-1\) |
| `tableName` | string | Yes | DynamoDB table name \(e.g., "Users", "Orders"\) |
| `filterExpression` | string | No | Filter expression for results \(e.g., "age &gt; :minAge AND #status = :status"\) |
| `projectionExpression` | string | No | Attributes to retrieve \(e.g., "pk, sk, #name, email"\) |
| `expressionAttributeNames` | json | No | Attribute name mappings for reserved words \(e.g., \{"#name": "name", "#status": "status"\}\) |
| `expressionAttributeValues` | json | No | Expression attribute values \(e.g., \{":minAge": 18, ":status": "active"\}\) |
| `limit` | number | No | Maximum number of items to return \(e.g., 10, 50, 100\) |
| `exclusiveStartKey` | json | No | Pagination token from a previous scan's lastEvaluatedKey to continue fetching results |
| `indexName` | string | No | Secondary index to scan instead of the table \(e.g., "GSI1"\) |
| `consistentRead` | boolean | No | Use a strongly consistent read \(default: false\). Not supported on global secondary indexes |
| `segment` | number | No | Segment to scan in a parallel scan \(0 to totalSegments - 1\). Requires totalSegments |
| `totalSegments` | number | No | Total number of segments in a parallel scan \(1-1000000\). Requires segment |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `items` | array | Array of items returned |
| `count` | number | Number of items returned |
| `scannedCount` | number | Number of items evaluated before the filter expression was applied |
| `lastEvaluatedKey` | json | Pagination token to pass as exclusiveStartKey to fetch the next page of results |

### DynamoDB Update

Update an item in a DynamoDB table

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `region` | string | Yes | AWS region \(e.g., us-east-1\) |
| `tableName` | string | Yes | DynamoDB table name \(e.g., "Users", "Orders"\) |
| `key` | json | Yes | Primary key of the item to update \(e.g., \{"pk": "USER#123"\} or \{"pk": "ORDER#456", "sk": "ITEM#789"\}\) |
| `updateExpression` | string | Yes | Update expression \(e.g., "SET #name = :name, age = :age" or "SET #count = #count + :inc"\) |
| `expressionAttributeNames` | json | No | Attribute name mappings for reserved words \(e.g., \{"#name": "name", "#count": "count"\}\) |
| `expressionAttributeValues` | json | No | Expression attribute values \(e.g., \{":name": "John", ":age": 30, ":inc": 1\}\) |
| `conditionExpression` | string | No | Condition that must be met for the update to succeed \(e.g., "attribute_exists\(pk\)" or "version = :expectedVersion"\) |
| `returnValues` | string | No | Which attributes to return as item: "ALL_NEW" \(default\), "UPDATED_NEW", "ALL_OLD", "UPDATED_OLD", or "NONE" |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `item` | json | Item attributes selected by returnValues \(all attributes after the update by default\) |

### DynamoDB Delete

Delete an item from a DynamoDB table

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `region` | string | Yes | AWS region \(e.g., us-east-1\) |
| `tableName` | string | Yes | DynamoDB table name \(e.g., "Users", "Orders"\) |
| `key` | json | Yes | Primary key of the item to delete \(e.g., \{"pk": "USER#123"\} or \{"pk": "ORDER#456", "sk": "ITEM#789"\}\) |
| `conditionExpression` | string | No | Condition that must be met for the delete to succeed \(e.g., "attribute_exists\(pk\)"\) |
| `expressionAttributeNames` | json | No | Attribute name mappings for reserved words used in conditionExpression \(e.g., \{"#status": "status"\}\) |
| `expressionAttributeValues` | json | No | Expression attribute values used in conditionExpression \(e.g., \{":status": "active"\}\) |
| `returnValues` | string | No | Set to "ALL_OLD" to return the deleted item as attributes \(default: "NONE"\) |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `attributes` | json | Deleted item, when returnValues is ALL_OLD \(null if no item existed\) |

### DynamoDB Introspect

Introspect DynamoDB to list tables or get detailed schema information for a specific table

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `region` | string | Yes | AWS region \(e.g., us-east-1\) |
| `tableName` | string | No | Optional table name to get detailed schema \(e.g., "Users", "Orders"\). If not provided, lists all tables. |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `tables` | array | List of table names in the region |
| `tableDetails` | json | Detailed schema for a specific table \(tableName, tableStatus, keySchema, attributeDefinitions, globalSecondaryIndexes, localSecondaryIndexes, itemCount, tableSizeBytes, billingMode, tableArn, creationDateTime, deletionProtectionEnabled, streamEnabled, streamViewType, latestStreamArn\) |
