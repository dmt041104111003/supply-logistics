-- Preserve legacy PostgreSQL audit references when Hibernate expects quoted names.
DO $$
DECLARE
    target_table text;
    canonical text;
    legacy text;
BEGIN
    FOREACH target_table IN ARRAY ARRAY['payment', 'bulkpayment']
    LOOP
        FOREACH canonical IN ARRAY ARRAY[
            'createdBy_id', 'updatedBy_id', 'paymentConfirmedByUser_id'
        ]
        LOOP
            legacy := lower(canonical);
            IF EXISTS (SELECT FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = target_table AND column_name = legacy)
            THEN
                IF EXISTS (SELECT FROM information_schema.columns
                    WHERE table_schema = current_schema() AND table_name = target_table AND column_name = canonical)
                THEN
                    EXECUTE format('UPDATE %I SET %I = %I WHERE %I IS NULL AND %I IS NOT NULL',
                        target_table, canonical, legacy, canonical, legacy);
                ELSE
                    EXECUTE format('ALTER TABLE %I RENAME COLUMN %I TO %I', target_table, legacy, canonical);
                END IF;
            END IF;
        END LOOP;
    END LOOP;
    -- These explicit legacy mappings are lower-case in the entity, unlike implicit audit fields.
    FOREACH canonical IN ARRAY ARRAY[
        'stockOrder_id', 'payingCompany_id', 'recipientCompany_id',
        'recipientUserCustomer_id', 'representativeOfRecipientUserCustomer_id',
        'receiptDocument_id', 'bulkPayment_id', 'paymentConfirmedByCompany_id'
    ]
    LOOP
        legacy := lower(canonical);
        FOREACH target_table IN ARRAY ARRAY['payment', 'bulkpayment']
        LOOP
            IF EXISTS (SELECT FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = target_table AND column_name = canonical)
            THEN
                IF EXISTS (SELECT FROM information_schema.columns
                    WHERE table_schema = current_schema() AND table_name = target_table AND column_name = legacy)
                THEN
                    EXECUTE format('UPDATE %I SET %I = %I WHERE %I IS NULL AND %I IS NOT NULL',
                        target_table, legacy, canonical, legacy, canonical);
                ELSE
                    EXECUTE format('ALTER TABLE %I RENAME COLUMN %I TO %I', target_table, canonical, legacy);
                END IF;
            END IF;
        END LOOP;
    END LOOP;
END $$;
