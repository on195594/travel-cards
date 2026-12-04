# 备份与恢复

Travel Cards 与 Meemo 共用同一个 MongoDB 实例。Travel Cards 只拥有其中的逻辑数据库 `travel_cards` 以及它引用的 R2 对象；实例本身的生命周期、认证、网络和卷都归 Meemo 管。

## 不要做

- `docker compose down -v`、全局 prune、重建 MongoDB、替换卷或修改认证；
- 不限定数据库的 dump／restore，或实例级 `--drop`。

dump 和 restore 一律用 `--db travel_cards`（或 `--nsInclude 'travel_cards.*'`）限定范围。归档放在仓库外，只给操作员读权限。

## 手动备份与恢复

没有备份脚本。需要时：

1. 记下当前应用 commit，`mongodump --db travel_cards --archive=<仓库外路径>`。
2. 恢复前先停 Travel Cards 容器，避免写入。
3. `mongorestore --nsInclude 'travel_cards.*' --drop --archive=<路径>`（`--drop` 只作用于 `travel_cards`），然后启动容器并检查 `/api/health/ready`。

操作共用的 MongoDB 或真实 R2 都属于生产操作，按 [AGENTS](../AGENTS.md) 先取得授权。
