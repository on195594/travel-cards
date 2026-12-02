# 备份与恢复

Travel Cards 与 Meemo 共用同一个 MongoDB 实例。Travel Cards 只拥有其中的逻辑数据库 `travel_cards` 以及它引用的 R2 对象；实例本身的生命周期、认证、网络和卷都归 Meemo 管。

## 不要做

- `docker compose down -v`、全局 prune、重建 MongoDB、替换卷或修改认证；
- 不限定数据库的 dump／restore，或实例级 `--drop`。

dump 和 restore 一律用 `--db travel_cards`（或 `--nsInclude 'travel_cards.*'`）限定范围。归档放在仓库外，只给操作员读权限。

## 恢复演练

`npm run test:recovery` 在一次性 MongoDB 容器中用合成数据走一遍 `mongodump` → `mongorestore`：核对攻略字段、slug 唯一索引、公开查询，以及一张合成图片的 SHA-256，同时检查同实例里的其他数据库没有被改动。演练不访问 R2。

## 生产恢复

目前没有生产备份脚本。需要时手动 dump `travel_cards`，并记下当时的应用 commit；恢复前先停 Travel Cards 的写入。操作共用的 MongoDB 或真实 R2 都属于生产操作，按 [AGENTS](../AGENTS.md) 先取得授权。
