---
name: PostgreSQL
source: Sim's guide page (github.com/simstudioai/sim, apps/docs/content/docs/integrations/postgresql.mdx, commit 50dd74c0, Apache-2.0)
---

# PostgreSQL

In Artifacts the person connects it in Tool kit (its details are saved encrypted and never shown to you). Run a tool with `integration_run` and its id (the `### <Tool>` headings below, as `postgresql_…` ids that `integration_list` names); `integration_tool_schemas` gives its input. Where this page speaks of a block, Sim's workflow editor, the same tools are yours. The connection's own fields (host, port, login, key) are filled for you: leave them out.

Use [PostgreSQL](https://www.postgresql.org/) to query and modify rows, execute SQL, and inspect tables, columns, keys, and indexes. Schema inspection lets a workflow discover the database structure before generating a query.

### Connection setup

In **Integrations**, add a connection with the host, port, database, username, password, and transport-security settings. Sim proves the connection with `SELECT 1` before saving it encrypted, then reads it on the server for each run; the block, the workflow, and agents never see the password. Reconnect the connection from Integrations when its credentials change. The runtime must be able to reach the database host.

- **Preferred** encrypts when the server offers TLS and otherwise connects without it. An attacker on the network can force that fallback, so choose **Required** when the server supports TLS.
- **Required** always encrypts but does not verify the server certificate, like libpq's `sslmode=require`.
- **Disabled** never encrypts. Use it only on a network whose confidentiality you control.

Workflows built before saved connections keep their inline connection fields and run unchanged.

## What it does

Query or modify PostgreSQL rows, execute SQL, and inspect tables, columns, keys, and indexes.

## Tools

### PostgreSQL Query

Execute a SELECT query on PostgreSQL database

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `query` | string | Yes | SQL SELECT query to execute |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `rows` | array | Array of rows returned from the query |
| `rowCount` | number | Number of rows returned |

### PostgreSQL Insert

Insert data into PostgreSQL database

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `table` | string | Yes | Table name to insert data into |
| `data` | object | Yes | Data object to insert \(key-value pairs\) |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `rows` | array | Inserted data \(if RETURNING clause used\) |
| `rowCount` | number | Number of rows inserted |

### PostgreSQL Update

Update data in PostgreSQL database

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `table` | string | Yes | Table name to update data in |
| `data` | object | Yes | Data object with fields to update \(key-value pairs\) |
| `where` | string | Yes | WHERE clause condition \(without WHERE keyword\) |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `rows` | array | Updated data \(if RETURNING clause used\) |
| `rowCount` | number | Number of rows updated |

### PostgreSQL Delete

Delete data from PostgreSQL database

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `table` | string | Yes | Table name to delete data from |
| `where` | string | Yes | WHERE clause condition \(without WHERE keyword\) |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `rows` | array | Deleted data \(if RETURNING clause used\) |
| `rowCount` | number | Number of rows deleted |

### PostgreSQL Execute

Execute raw SQL query on PostgreSQL database

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `query` | string | Yes | Raw SQL query to execute |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `rows` | array | Array of rows returned from the query |
| `rowCount` | number | Number of rows affected |

### PostgreSQL Introspect

Introspect PostgreSQL database schema to retrieve table structures, columns, and relationships

#### Input

| Parameter | Type | Required | Description |
| --------- | ---- | -------- | ----------- |
| `schema` | string | No | Schema to introspect \(default: public\) |

#### Output

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `message` | string | Operation status message |
| `tables` | array | Array of table schemas with columns, keys, and indexes |
|   ↳ `name` | string | Table name |
|   ↳ `schema` | string | Schema name \(e.g., public\) |
|   ↳ `columns` | array | Table columns |
|     ↳ `name` | string | Column name |
|     ↳ `type` | string | Data type \(e.g., integer, varchar, timestamp\) |
|     ↳ `nullable` | boolean | Whether the column allows NULL values |
|     ↳ `default` | string | Default value expression |
|     ↳ `isPrimaryKey` | boolean | Whether the column is part of the primary key |
|     ↳ `isForeignKey` | boolean | Whether the column is a foreign key |
|     ↳ `references` | object | Foreign key reference information |
|       ↳ `table` | string | Referenced table name |
|       ↳ `column` | string | Referenced column name |
|   ↳ `primaryKey` | array | Primary key column names |
|   ↳ `foreignKeys` | array | Foreign key constraints |
|     ↳ `column` | string | Local column name |
|     ↳ `referencesTable` | string | Referenced table name |
|     ↳ `referencesColumn` | string | Referenced column name |
|   ↳ `indexes` | array | Table indexes |
|     ↳ `name` | string | Index name |
|     ↳ `columns` | array | Columns included in the index |
|     ↳ `unique` | boolean | Whether the index enforces uniqueness |
| `schemas` | array | List of available schemas in the database |
