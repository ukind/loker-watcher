---
status: diagnostic
repository: feature-add-support-for-glints
branch: ukind/feature/add-support-for-glints
commit: 16be6a48
date: 2026-12-12T15:32:01+0700
last_updated: 2026-12-12T15:32:01+0700
author: Yogiswara Utama
---

# Glints current-condition ERD

## Scope

This diagram separates persistent data from per-run values.
It does not define a new feature.
It does not change source code.

The `state_commit` key is a diagram key. It is not a field in `AppState`.

## Entity lifetime

| Entity | Lifetime | Key |
|---|---|---|
| `WATCHER_CONFIG` | Persistent file | `config_path` |
| `GLINTS_SURFACE` | Persistent config entry | `type`, `value` |
| `APP_STATE_SNAPSHOT` | Persistent committed state version | `state_commit` |
| `SEEN_POST_RECORD` | Persistent record in a state snapshot | `state_commit`, `post_id` |
| `JUDGED_PAIR_RECORD` | Persistent record in a state snapshot | `state_commit`, `post_id`, `pair_key` |
| `WATCH_RUN` | Per run | `run_id` |
| `RECENCY_CUTOFF` | Per run | `run_id` |
| `GLINTS_FETCH_RESULT` | Per run | `run_id` |
| `GLINTS_CANDIDATE` | Per run | `run_id`, `id` |
| `DETAIL_FACTS` | Per run | `run_id`, `post_id` |
| `GLINTS_POST` | Per run | `run_id`, `id` |
| `POST_SURFACE` | Per run | `run_id`, `post_id`, `surface_type`, `surface_value` |
| `RECENT_POST` | Per-run view | `run_id`, `post_id` |
| `JUDGE_TASK` | Per run | `run_id`, `post_id`, `pair_key` |
| `JUDGE_VERDICT` | Per run | `run_id`, `post_id`, `pair_key` |
| `DIGEST_MATCH` | Per run | `run_id`, `post_id`, `pair_key` |

## ERD

```mermaid
erDiagram
    WATCHER_CONFIG ||--o{ GLINTS_SURFACE : contains
    WATCH_RUN ||--|| WATCHER_CONFIG : uses
    WATCH_RUN ||--|| APP_STATE_SNAPSHOT : loads
    WATCH_RUN ||--|| RECENCY_CUTOFF : has
    WATCH_RUN ||--o{ GLINTS_FETCH_RESULT : produces
    GLINTS_FETCH_RESULT ||--o{ GLINTS_CANDIDATE : contains
    GLINTS_CANDIDATE ||--|| GLINTS_POST : mints
    GLINTS_CANDIDATE ||--o| DETAIL_FACTS : optional_enrichment
    DETAIL_FACTS ||--o| GLINTS_POST : enriches
    GLINTS_POST ||--o{ POST_SURFACE : carries
    POST_SURFACE }o--|| GLINTS_SURFACE : references
    WATCH_RUN ||--o{ GLINTS_POST : scopes
    GLINTS_POST ||--o| RECENT_POST : within_cutoff
    RECENT_POST ||--o{ JUDGE_TASK : resolves
    APP_STATE_SNAPSHOT ||--o{ SEEN_POST_RECORD : contains
    APP_STATE_SNAPSHOT ||--o{ JUDGED_PAIR_RECORD : contains
    JUDGE_TASK ||--o| JUDGE_VERDICT : produces
    JUDGE_VERDICT ||--o| DIGEST_MATCH : accepts

    WATCHER_CONFIG {
        string config_path PK
        string keywords
        string negative_keywords
        int recency_hours
        int scroll_rounds
    }

    GLINTS_SURFACE {
        string type PK
        string value PK
        string keywords
        string negative_keywords
    }

    APP_STATE_SNAPSHOT {
        string state_commit PK
        int version
        string loaded_at
    }

    SEEN_POST_RECORD {
        string state_commit PK,FK
        string post_id PK
        string first_seen_at
    }

    JUDGED_PAIR_RECORD {
        string state_commit PK,FK
        string post_id PK
        string pair_key PK
        string judged_at
    }

    WATCH_RUN {
        string run_id PK
        string started_at
        string state_commit FK
    }

    RECENCY_CUTOFF {
        string run_id PK,FK
        string cutoff
    }

    GLINTS_FETCH_RESULT {
        string run_id PK,FK
        int candidate_count
        int recent_distinct_proxy
        int pages
        string stop_reason
    }

    GLINTS_CANDIDATE {
        string run_id PK,FK
        string id PK
        string title
        string company
        string city
        string salary
        string created_at
    }

    DETAIL_FACTS {
        string run_id PK,FK
        string post_id PK
        string employment_type
        string skills
        string description_head
    }

    GLINTS_POST {
        string run_id PK,FK
        string id PK
        string text
        string author
        string permalink
        string timestamp
    }

    POST_SURFACE {
        string run_id PK,FK
        string post_id PK,FK
        string surface_type PK
        string surface_value PK
    }

    RECENT_POST {
        string run_id PK,FK
        string post_id PK,FK
    }

    JUDGE_TASK {
        string run_id PK,FK
        string post_id PK,FK
        string pair_key PK
        string keywords
        string negative_keywords
    }

    JUDGE_VERDICT {
        string run_id PK,FK
        string post_id PK,FK
        string pair_key PK,FK
        bool relevant
        bool location_ok
    }

    DIGEST_MATCH {
        string run_id PK,FK
        string post_id PK,FK
        string pair_key PK,FK
    }
```

## Data flow

1. `WATCHER_CONFIG` supplies `GLINTS_SURFACE` entries.
2. `WATCH_RUN` loads one `APP_STATE_SNAPSHOT`.
3. `WATCH_RUN` computes one `RECENCY_CUTOFF`.
4. The Glints fetch produces one `GLINTS_FETCH_RESULT` for the run.
5. Each `GLINTS_CANDIDATE` mints one `GLINTS_POST`.
6. `DETAIL_FACTS` are optional. The current `all`-only path skips them.
7. `GLINTS_POST` entries within the cutoff become `RECENT_POST` rows.
8. `RECENT_POST` rows resolve to `JUDGE_TASK` rows.
9. `APP_STATE_SNAPSHOT` filters tasks through `SEEN_POST_RECORD` and `JUDGED_PAIR_RECORD`.
10. The judge produces `JUDGE_VERDICT` rows. A digest match needs `relevant` and `locationOk`.

## Source anchors

- Config surface shape: `src/config-file.ts:20`.
- `GlintsCandidate`: `src/glints-parser.ts:171`.
- Empty `SearchTerm` for `all`: `src/glints-parser.ts:148`.
- `Post`: `src/types.ts:11`.
- `GlintsFetchResult`: `src/fetch-glints.ts:191`.
- `JudgeTask`: `src/judge-tasks.ts:25`.
- LLM relevance criteria: `src/judge-prompts.ts:79`.
- State load and prune: `src/state.ts:212`.

## Snapshot A: probe run 48952079706

| Field | Value |
|---|---|
| Fetch window | 2026-12-12T08:25:21Z to 2026-12-12T08:27:32Z |
| Raw candidates | 650 |
| Recent proxy count | 104 |
| Older than 72 hours | 546 |
| Pages | 13 |
| Stop reason | `target` |
| Detail-enriched posts | 0 |
| Card-only posts | 650 |
| Detail faults | 0 |

The probe does not call the judge. It does not produce a pending count.

### Full-title census

- Exact configured phrase matches: 0.
- Titles with `designer` or `desainer`: 2.
- `Interior Designer`: created 2026-10-02T07:26:53Z. It is older than the cutoff.
- `Male Apparel Fashion Designer`: created 2026-12-09T03:57:51Z. It is older than the cutoff.
- Neither designer title is an exact configured phrase match.
- Two recent titles use broader creative terms: `Creative Content Creator` and `Creative Marketing`.

The census is diagnostic only. It is not a regex gate.

## Snapshot B: watch run 48950787858

| Field | Value |
|---|---|
| Run start | 2026-12-12T08:10:16Z |
| Glints candidates | 650 |
| Glints recent proxy | 103 |
| Glints `actual` | 1 |
| Glints shortfall | 99 |
| All-platform candidate posts | 316 |
| All-platform pending pairs | 316 |
| State commit | `4f6fd987` |
| State commit time | 2026-12-12T08:17:37Z |

The run log contains this line:

```text
glints all: target 100, actual 1, shortfall 99 (recent distinct, pending pairs)
```

Only this watch run log was read. Later runs are not claimed.

## Cross-snapshot diagnostic join

The probe fetch occurred after the state commit.

The join compares probe IDs from 08:25Z with state committed at 08:17Z.

| Joined result | Count |
|---|---:|
| Recent probe IDs | 104 |
| Recent probe IDs with a judged record in `4f6fd987` | 103 |
| Recent probe IDs absent from `4f6fd987` | 1 |

The absent ID is `L2 SOC Analyst / Duty Lead`.
Its `createdAt` value is 2026-12-12T08:22:20Z.
The state commit predates that post.

This 103 / 1 split is a cross-snapshot residual. It is not a measured pending count.

## Open scope

The enrichment subset remains open. The FRD does not record it as a decision.
