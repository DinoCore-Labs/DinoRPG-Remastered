BEGIN;

LOCK TABLE
    "MtDungeonRun",
    "MtDungeonProgress",
    "MtDungeonFightAttempt"
IN ACCESS EXCLUSIVE MODE;

-- Collect active explorations that must inherit
-- discoveries from another party leader.

CREATE TEMP TABLE live_merge
ON COMMIT DROP AS

SELECT
    r.id,
    r."userId",
    split_part(r."mapId", '_', 1) AS "dungeonId",

    r."stageStates" || jsonb_build_object(
        r."mapId",
        jsonb_build_object(
            'keys', r.keys,
            'flags', r.flags,
            'fog', CASE
                WHEN r.fog IS NOT NULL THEN ARRAY(
                    SELECT get_byte(r.fog, i)
                    FROM generate_series(
                        0,
                        length(r.fog) - 1
                    ) AS g(i)
                    ORDER BY i
                )
            END
        )
    ) AS "stageStates"

FROM "MtDungeonRun" r

WHERE EXISTS (
    SELECT 1
    FROM "MtDungeonProgress" p
    WHERE p."userId" = r."userId"
      AND p."dungeonId" = split_part(r."mapId", '_', 1)
      AND p."leaderDinozId" <> r."leaderDinozId"
);

-- Never modify an exploration with an unresolved
-- interaction or fight.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM live_merge l
        JOIN "MtDungeonRun" r ON r.id = l.id

        WHERE r.locked
           OR r.pending IS NOT NULL
           OR EXISTS (
                SELECT 1
                FROM "MtDungeonFightAttempt" f

                WHERE f."runId" = r.id
                  AND f.status IN (
                      'PREPARED',
                      'PROCESSING',
                      'REVIEW'
                  )
           )
    ) THEN
        RAISE EXCEPTION
            'Unresolved interaction or fight in a dungeon to merge';
    END IF;
END $$;

-- Only one active exploration per account and dungeon,
-- regardless of the current stage or party leader.

CREATE UNIQUE INDEX "MtDungeonRun_account_dungeon_idx"
ON "MtDungeonRun" (
    "userId",
    (split_part("mapId", '_', 1))
);

-- Merge all discoveries from previous party leaders.

CREATE TEMP TABLE merged
ON COMMIT DROP AS

WITH sources AS (

    -- Permanent discoveries from previous explorations.

    SELECT
        "userId",
        "dungeonId",
        "stageStates"
    FROM "MtDungeonProgress"

    UNION ALL

    -- Current discoveries from active explorations.

    SELECT
        "userId",
        "dungeonId",
        "stageStates"
    FROM live_merge

),

stages AS (

    SELECT
        "userId",
        "dungeonId",
        e.key AS stage,
        jsonb_agg(e.value) AS states

    FROM
        sources,
        jsonb_each("stageStates") e

    GROUP BY 1, 2, 3

),

maps AS (
    SELECT
        "userId",
        "dungeonId",
        stage,

        jsonb_build_object(

            -- Union of completed interactions.

            'flags', ARRAY(
                SELECT DISTINCT f::int
                FROM
                    jsonb_array_elements(states) s,
                    jsonb_array_elements_text(
                        s->'flags'
                    ) AS t(f)
                ORDER BY 1
            ),

            -- Keep every collected key.

            'keys', ARRAY(
                SELECT bool_or(v::boolean)
                FROM
                    jsonb_array_elements(states) s,
                    jsonb_array_elements_text(
                        s->'keys'
                    ) WITH ORDINALITY AS t(v, i)
                GROUP BY i
                ORDER BY i
            ),

            -- Combine discovered fog bits byte by byte.

            'fog', (
                SELECT jsonb_agg(b ORDER BY i)
                FROM (
                    SELECT
                        i,
                        bit_or(v::int) AS b
                    FROM
                        jsonb_array_elements(states) s,
                        jsonb_array_elements_text(
                            NULLIF(s->'fog', 'null'::jsonb)
                        ) WITH ORDINALITY AS t(v, i)
                    GROUP BY i
                ) bytes
            )

        ) AS state

    FROM stages
)

SELECT
    "userId",
    "dungeonId",
    MAX("updatedAt") AS "updatedAt",

    COALESCE(
        jsonb_object_agg(stage, state)
            FILTER (WHERE stage IS NOT NULL),
        '{}'
    ) AS "stageStates"

FROM (
    SELECT
        "userId",
        "dungeonId",
        MAX("updatedAt") AS "updatedAt"
    FROM "MtDungeonProgress"
    GROUP BY 1, 2
) p

LEFT JOIN maps USING ("userId", "dungeonId")

GROUP BY 1, 2;


-- Update the timestamp of merged account discoveries.

UPDATE merged m
SET "updatedAt" = now()

FROM live_merge l

WHERE m."userId" = l."userId"
  AND m."dungeonId" = l."dungeonId";

-- Restore merged discoveries into active explorations.
-- Preserve party leader, position and current stage.

UPDATE "MtDungeonRun" r

SET
    "stageStates" = m."stageStates",

    keys = ARRAY(
        SELECT v::boolean
        FROM jsonb_array_elements_text(
            m."stageStates" -> r."mapId" -> 'keys'
        ) WITH ORDINALITY AS t(v, i)
        ORDER BY i
    ),

    flags = ARRAY(
        SELECT v::int
        FROM jsonb_array_elements_text(
            m."stageStates" -> r."mapId" -> 'flags'
        ) WITH ORDINALITY AS t(v, i)
        ORDER BY i
    ),

    fog = CASE
        WHEN r.fog IS NULL THEN NULL
        ELSE (
            SELECT decode(
                string_agg(
                    lpad(to_hex(v::int), 2, '0'),
                    ''
                    ORDER BY i
                ),
                'hex'
            )
            FROM jsonb_array_elements_text(
                m."stageStates" -> r."mapId" -> 'fog'
            ) WITH ORDINALITY AS t(v, i)
        )
    END,

    revision = r.revision + 1,
    "updatedAt" = now()

FROM live_merge l

JOIN merged m
    USING ("userId", "dungeonId")

WHERE r.id = l.id;

-- All previous discoveries are now stored
-- in the temporary merged table.

DELETE FROM "MtDungeonProgress";

-- PostgreSQL also removes constraints and indexes
-- depending on the removed column.

ALTER TABLE "MtDungeonProgress"
DROP COLUMN "leaderDinozId";

ALTER TABLE "MtDungeonProgress"
ADD PRIMARY KEY ("userId", "dungeonId");

-- Restore merged discoveries.

INSERT INTO "MtDungeonProgress" (
    "userId",
    "dungeonId",
    "updatedAt",
    "stageStates"
)
SELECT
    "userId",
    "dungeonId",
    "updatedAt",
    "stageStates"
FROM merged;

COMMIT;