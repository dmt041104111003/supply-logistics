-- Older local PostgreSQL schemas folded these unquoted identifiers to lower case.
-- Preserve existing foreign keys on rename, and preserve populated canonical values
-- if Hibernate already added a second pair of columns at startup.
DO $$
DECLARE
    canonical text;
    legacy text;
BEGIN
    FOREACH canonical IN ARRAY ARRAY['createdBy_id', 'updatedBy_id']
    LOOP
        legacy := lower(canonical);
        IF EXISTS (
            SELECT FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'stockorder' AND column_name = legacy
        ) THEN
            IF EXISTS (
                SELECT FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'stockorder' AND column_name = canonical
            ) THEN
                EXECUTE format('UPDATE stockorder SET %1$I = %2$I WHERE %1$I IS NULL AND %2$I IS NOT NULL', canonical, legacy);
            ELSE
                EXECUTE format('ALTER TABLE stockorder RENAME COLUMN %I TO %I', legacy, canonical);
            END IF;
        END IF;
    END LOOP;
END $$;
