-- Optional psql fixture, not a Flyway migration. Requires the local demo seed
-- in the dedicated QA Compose project. Use -h 127.0.0.1 -p 55433 -d inatrace
-- -v deep_qa=on. Add -v rehearsal=on to execute every check then roll back.
-- After committing, restore the isolated pre-run snapshot for a full reset;
-- don't delete stock history or run this file on a shared database.
\set ON_ERROR_STOP on
\encoding UTF8
\if :{?deep_qa}
\else
    \set deep_qa off
\endif
\if :{?rehearsal}
\else
    \set rehearsal off
\endif
SELECT current_database() = 'inatrace' AND :'HOST' = '127.0.0.1'
       AND :'PORT' = '55433' AND current_user = 'inatrace'
       AND :'deep_qa'::boolean AS qa_target
\gset
\if :qa_target
\else
    DO $$ BEGIN RAISE EXCEPTION 'This fixture requires explicit opt-in on the isolated QA database'; END $$;
\endif

BEGIN;
SELECT pg_advisory_xact_lock(1427661902);

SELECT id AS company_a FROM company WHERE abbreviation = 'VNDEMO-COOP' AND status = 'ACTIVE' \gset
SELECT id AS company_x FROM company WHERE abbreviation = 'VNDEMO-EXPORT' AND status = 'ACTIVE' \gset
SELECT id AS company_b FROM company WHERE abbreviation = 'VNDEMO-BUYER' AND status = 'ACTIVE' \gset
SELECT id AS country_vn FROM country WHERE code = 'VN' \gset
SELECT id AS product_type_coffee FROM producttype WHERE code = 'COFFEE' \gset
SELECT id AS unit_kg FROM measureunittype WHERE code = 'WEIGHT_KG' \gset
SELECT id AS facility_type_storage FROM facilitytype WHERE code = 'STORAGE' \gset
SELECT id AS chain FROM valuechain WHERE name = 'Cà phê Bền vững Việt Nam' AND valuechainstatus = 'ENABLED'
    AND producttype_id = :product_type_coffee \gset
SELECT id AS semi_green FROM semiproduct WHERE name = 'Cà phê nhân VNDEMO' AND isbuyable
    AND measurementunittype_id = :unit_kg \gset
SELECT id AS facility_a_depot FROM facility WHERE company_id = :company_a AND name = 'Kho mẫu Cao Nguyên'
    AND NOT isdeactivated AND iscollectionfacility \gset
SELECT id AS farmer_a FROM usercustomer WHERE company_id = :company_a AND farmercompanyinternalid = 'VNDEMO-F01'
    AND type = 'FARMER' \gset
SELECT id AS plot_a FROM plot WHERE farmer_id = :farmer_a AND plotname = 'VNDEMO-P01' \gset
SELECT id AS baseline_lot_a FROM stockorder WHERE company_id = :company_a AND facility_id = :facility_a_depot
    AND producerusercustomer_id = :farmer_a AND identifier = 'VNDEMO-LOT-001'
    AND ordertype = 'PURCHASE_ORDER' AND semiproduct_id = :semi_green AND availablequantity = 100 \gset
SELECT id AS seed_admin FROM "User" WHERE email = 'system-admin@inatrace.test'
    AND status = 'ACTIVE' AND role = 'SYSTEM_ADMIN' AND password IS NOT NULL \gset

INSERT INTO currencytype (code, label, enabled)
SELECT 'VND', 'Vietnamese đồng', true
WHERE NOT EXISTS (SELECT FROM currencytype WHERE code = 'VND');
SELECT id AS currency_vnd FROM currencytype WHERE code = 'VND' AND enabled \gset

INSERT INTO company (entityversion, abbreviation, name, status, headquarters_country_id)
SELECT 0, x.slug, x.slug, x.status, :country_vn
FROM (VALUES ('VNQA-REGISTERED', 'REGISTERED'), ('VNQA-DEACTIVATED', 'DEACTIVATED')) AS x(slug, status)
WHERE NOT EXISTS (SELECT FROM company c WHERE c.abbreviation = x.slug);
SELECT id AS company_registered FROM company WHERE abbreviation = 'VNQA-REGISTERED' AND status = 'REGISTERED' \gset
SELECT id AS company_deactivated FROM company WHERE abbreviation = 'VNQA-DEACTIVATED' AND status = 'DEACTIVATED' \gset

CREATE TEMP TABLE deep_qa_account (email text PRIMARY KEY, role text, status text, member boolean) ON COMMIT DROP;
INSERT INTO deep_qa_account VALUES
    ('qa-system-global@inatrace.test', 'SYSTEM_ADMIN', 'ACTIVE', false),
    ('qa-no-company@inatrace.test', 'USER', 'ACTIVE', false),
    ('qa-unconfirmed@inatrace.test', 'USER', 'UNCONFIRMED', true),
    ('qa-confirmed@inatrace.test', 'USER', 'CONFIRMED_EMAIL', true),
    ('qa-deactivated@inatrace.test', 'USER', 'DEACTIVATED', true);

-- These accounts share the existing isolated demo test credential. Read only
-- its encoded value within the DB; never emit it or copy it to another DB.
INSERT INTO "User" (creationtimestamp, updatetimestamp, email, entityversion, language, name, password, role, status, surname)
SELECT now(), now(), a.email, 0, 'EN', split_part(a.email, '@', 1), s.password, a.role, a.status, 'VNQA'
FROM deep_qa_account a CROSS JOIN "User" s
WHERE s.id = :seed_admin AND NOT EXISTS (SELECT FROM "User" u WHERE u.email = a.email);

INSERT INTO companyuser (entityversion, role, company_id, user_id)
SELECT 0, 'COMPANY_USER', :company_a, u.id
FROM deep_qa_account a JOIN "User" u ON u.email = a.email
WHERE a.member AND NOT EXISTS (SELECT FROM companyuser m WHERE m.user_id = u.id AND m.company_id = :company_a);

INSERT INTO valuechain (creationtimestamp, updatetimestamp, description, entityversion, name,
                        valuechainstatus, "createdBy_id", producttype_id)
SELECT now(), now(), 'Disposable QA status control', 0, 'VNQA-VC-DISABLED', 'DISABLED', :seed_admin, :product_type_coffee
WHERE NOT EXISTS (SELECT FROM valuechain WHERE name = 'VNQA-VC-DISABLED');
SELECT id AS chain_disabled FROM valuechain WHERE name = 'VNQA-VC-DISABLED' AND valuechainstatus = 'DISABLED' \gset

INSERT INTO semiproduct (creationtimestamp, updatetimestamp, description, isbuyable, issku, isskuendcustomer,
                         name, measurementunittype_id)
SELECT now(), now(), 'Synthetic processing output', false, false, false, 'VNQA-Roasted-Coffee', :unit_kg
WHERE NOT EXISTS (SELECT FROM semiproduct WHERE name = 'VNQA-Roasted-Coffee');
SELECT id AS semi_roasted FROM semiproduct WHERE name = 'VNQA-Roasted-Coffee'
    AND measurementunittype_id = :unit_kg AND NOT isbuyable \gset
INSERT INTO semiproducttranslation (language, entityversion, name, description, semiproduct_id)
SELECT 'EN', 0, 'VNQA-Roasted-Coffee', 'Synthetic processing output', :semi_roasted
WHERE NOT EXISTS (SELECT FROM semiproducttranslation WHERE semiproduct_id = :semi_roasted AND language = 'EN');
INSERT INTO valuechainsemiproduct (valuechain_id, semiproduct_id)
SELECT :chain, :semi_roasted
WHERE NOT EXISTS (SELECT FROM valuechainsemiproduct WHERE valuechain_id = :chain AND semiproduct_id = :semi_roasted);

INSERT INTO product (description, name, entityversion, status, company_id, valuechain_id)
SELECT 'Synthetic QA coffee', 'VNQA-A-COFFEE', 0, 'ACTIVE', :company_a, :chain
WHERE NOT EXISTS (SELECT FROM product WHERE company_id = :company_a AND name = 'VNQA-A-COFFEE');
SELECT id AS product_a FROM product WHERE company_id = :company_a AND name = 'VNQA-A-COFFEE'
    AND valuechain_id = :chain AND status = 'ACTIVE' FOR UPDATE \gset
-- ProductService.createProduct persists six distinct content sections.
-- Initialize all six only on our bare fixture, never on an API-created product
-- or partially initialized record. ProductLabelContent copies these defaults.
SELECT num_nonnulls(process_id, responsibility_id, sustainability_id, settings_id,
                    journey_id, businesstocustomersettings_id) = 0 AS bare_product,
       num_nonnulls(process_id, responsibility_id, sustainability_id, settings_id,
                    journey_id, businesstocustomersettings_id) = 6 AS label_ready
FROM product WHERE id = :product_a
\gset
\if :bare_product
    WITH proc AS (INSERT INTO process DEFAULT VALUES RETURNING id),
         resp AS (INSERT INTO responsibility DEFAULT VALUES RETURNING id),
         sust AS (INSERT INTO sustainability DEFAULT VALUES RETURNING id),
         sett AS (INSERT INTO productsettings (language) VALUES ('EN') RETURNING id),
         jour AS (INSERT INTO productjourney (markers) VALUES ('') RETURNING id),
         b2c AS (INSERT INTO businesstocustomersettings (creationtimestamp, updatetimestamp, entityversion)
                 VALUES (now(), now(), 0) RETURNING id)
    UPDATE product p SET process_id = proc.id, responsibility_id = resp.id, sustainability_id = sust.id,
                         settings_id = sett.id, journey_id = jour.id, businesstocustomersettings_id = b2c.id,
                         entityversion = p.entityversion + 1
    FROM proc, resp, sust, sett, jour, b2c
    WHERE p.id = :product_a;
\elif :label_ready
\else
    DO $$ BEGIN RAISE EXCEPTION 'The QA product has partially initialized label content'; END $$;
\endif
INSERT INTO productcompany (type, company_id, product_id)
SELECT p.role, p.id, :product_a FROM (VALUES (:company_a, 'OWNER'), (:company_x, 'EXPORTER')) AS p(id, role)
WHERE NOT EXISTS (SELECT FROM productcompany pc WHERE pc.product_id = :product_a AND pc.company_id = p.id);
INSERT INTO finalproduct (creationtimestamp, updatetimestamp, description, entityversion, name,
                          measurementunittype_id, product_id)
SELECT now(), now(), 'Synthetic QA retail coffee', 0, 'VNQA-A-RETAIL', :unit_kg, :product_a
WHERE NOT EXISTS (SELECT FROM finalproduct WHERE product_id = :product_a AND name = 'VNQA-A-RETAIL');
SELECT id AS final_product_a FROM finalproduct WHERE product_id = :product_a AND name = 'VNQA-A-RETAIL'
    AND measurementunittype_id = :unit_kg \gset
INSERT INTO companycustomer (name, officialcompanyname, company_id, product_id, email)
SELECT 'VNQA-A-CUSTOMER', 'VNQA-A-CUSTOMER', :company_a, :product_a, 'qa-customer@inatrace.test'
WHERE NOT EXISTS (SELECT FROM companycustomer WHERE company_id = :company_a AND name = 'VNQA-A-CUSTOMER');
SELECT id AS customer_a FROM companycustomer WHERE company_id = :company_a AND name = 'VNQA-A-CUSTOMER'
    AND product_id = :product_a \gset

INSERT INTO facilitylocation (entityversion, pinname, address_city, address_country_id, ispubliclyvisible)
SELECT 0, p.pin, 'Buôn Ma Thuột', :country_vn, false
FROM (VALUES ('VNQA-A-STORE'), ('VNQA-X-RECEIVE')) AS p(pin)
WHERE NOT EXISTS (SELECT FROM facilitylocation WHERE pinname = p.pin);
SELECT id AS store_location FROM facilitylocation WHERE pinname = 'VNQA-A-STORE'
    AND address_country_id = :country_vn AND NOT ispubliclyvisible \gset
SELECT id AS receive_location FROM facilitylocation WHERE pinname = 'VNQA-X-RECEIVE'
    AND address_country_id = :country_vn AND NOT ispubliclyvisible \gset
INSERT INTO facility (creationtimestamp, updatetimestamp, entityversion, iscollectionfacility, isdeactivated,
                      ispublic, name, company_id, facilitylocation_id, facilitytype_id)
SELECT now(), now(), 0, false, false, false, f.name, f.company_id, f.location_id, :facility_type_storage
FROM (VALUES ('VNQA-A-STORE', :company_a, :store_location),
             ('VNQA-X-RECEIVE', :company_x, :receive_location)) AS f(name, company_id, location_id)
WHERE NOT EXISTS (SELECT FROM facility x WHERE x.company_id = f.company_id AND x.name = f.name);
SELECT id AS facility_a_store FROM facility WHERE company_id = :company_a AND name = 'VNQA-A-STORE'
    AND facilitylocation_id = :store_location AND facilitytype_id = :facility_type_storage
    AND NOT isdeactivated AND NOT ispublic \gset
SELECT id AS facility_x_receive FROM facility WHERE company_id = :company_x AND name = 'VNQA-X-RECEIVE'
    AND facilitylocation_id = :receive_location AND facilitytype_id = :facility_type_storage
    AND NOT isdeactivated AND NOT ispublic \gset
INSERT INTO facilitytranslation (language, entityversion, name, facility_id)
SELECT 'EN', 0, f.name, f.id
FROM (VALUES ('VNQA-A-STORE', :facility_a_store), ('VNQA-X-RECEIVE', :facility_x_receive)) AS f(name, id)
WHERE NOT EXISTS (SELECT FROM facilitytranslation t WHERE t.facility_id = f.id AND t.language = 'EN');
INSERT INTO facilityvaluechain (facility_id, valuechain_id)
SELECT f.id, :chain FROM (VALUES (:facility_a_store), (:facility_x_receive)) AS f(id)
WHERE NOT EXISTS (SELECT FROM facilityvaluechain x WHERE x.facility_id = f.id AND x.valuechain_id = :chain);
INSERT INTO facilitysemiproduct (creationtimestamp, updatetimestamp, entityversion, facility_id, semiproduct_id)
SELECT now(), now(), 0, x.facility, x.semi
FROM (VALUES (:facility_a_depot, :semi_roasted), (:facility_a_store, :semi_green),
             (:facility_a_store, :semi_roasted), (:facility_x_receive, :semi_roasted)) AS x(facility, semi)
WHERE NOT EXISTS (SELECT FROM facilitysemiproduct s WHERE s.facility_id = x.facility AND s.semiproduct_id = x.semi);

CREATE TEMP TABLE deep_qa_farmer (company_id bigint, code text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO deep_qa_farmer VALUES (:company_x, 'VNQA-F-X01'), (:company_b, 'VNQA-F-B01');
INSERT INTO usercustomerlocation (entityversion, pinname, address_city, address_country_id, ispubliclyvisible)
SELECT 0, f.code, 'Buôn Ma Thuột', :country_vn, false FROM deep_qa_farmer f
WHERE NOT EXISTS (SELECT FROM usercustomerlocation l WHERE l.pinname = f.code);
INSERT INTO usercustomer (company_id, farmercompanyinternalid, type, name, surname, farm_totalcultivatedarea,
                          farm_areaunit, farm_organic, usercustomerlocation_id)
SELECT f.company_id, f.code, 'FARMER', f.code, 'Synthetic', 1, 'ha', false, l.id
FROM deep_qa_farmer f JOIN usercustomerlocation l ON l.pinname = f.code
WHERE NOT EXISTS (SELECT FROM usercustomer u WHERE u.company_id = f.company_id AND u.farmercompanyinternalid = f.code);
INSERT INTO usercustomerproducttype (producttype_id, usercustomer_id)
SELECT :product_type_coffee, u.id FROM deep_qa_farmer f
JOIN usercustomer u ON u.company_id = f.company_id AND u.farmercompanyinternalid = f.code
WHERE NOT EXISTS (SELECT FROM usercustomerproducttype t WHERE t.producttype_id = :product_type_coffee AND t.usercustomer_id = u.id);
SELECT id AS farmer_x FROM usercustomer WHERE company_id = :company_x AND farmercompanyinternalid = 'VNQA-F-X01' AND type = 'FARMER' \gset
SELECT id AS farmer_b FROM usercustomer WHERE company_id = :company_b AND farmercompanyinternalid = 'VNQA-F-B01' AND type = 'FARMER' \gset

CREATE TEMP TABLE deep_qa_action (
    marker text PRIMARY KEY, lot_prefix text, kind text, owner_company bigint, source_facility bigint,
    input_semi bigint, output_semi bigint, qr_product bigint
) ON COMMIT DROP;
INSERT INTO deep_qa_action VALUES
    ('VNQA-A-PROCESS', 'QAPR', 'PROCESSING', :company_a, :facility_a_depot, :semi_green, :semi_roasted, NULL),
    ('VNQA-A-TRANSFER', 'QATR', 'TRANSFER', :company_a, :facility_a_depot, :semi_green, :semi_green, NULL),
    ('VNQA-A-QUOTE', 'QAQT', 'SHIPMENT', :company_a, :facility_a_depot, :semi_green, :semi_green, NULL),
    ('VNQA-A-QR', 'QAQR', 'GENERATE_QR_CODE', :company_a, :facility_a_depot, :semi_green, :semi_green, :final_product_a),
    ('VNQA-X-QUOTE', 'QAXQ', 'SHIPMENT', :company_x, :facility_x_receive, :semi_roasted, :semi_roasted, NULL),
    ('VNQA-X-QR', 'QAXR', 'GENERATE_QR_CODE', :company_x, :facility_x_receive, :semi_roasted, :semi_roasted, :final_product_a);

WITH inserted AS (
    INSERT INTO processingaction (creationtimestamp, updatetimestamp, entityversion, finalproductaction,
                                  prefix, publictimelinelabel, type, company_id, inputsemiproduct_id, qrcodeforfinalproduct_id)
    SELECT now(), now(), 0, false, a.lot_prefix, a.marker, a.kind, a.owner_company, a.input_semi, a.qr_product
    FROM deep_qa_action a
    WHERE NOT EXISTS (SELECT FROM processingaction p WHERE p.company_id = a.owner_company AND p.publictimelinelabel = a.marker)
    RETURNING id, publictimelinelabel
)
INSERT INTO processingactiontranslation (language, description, entityversion, name, processingaction_id)
SELECT 'EN', 'Synthetic QA action', 0, publictimelinelabel, id FROM inserted;

CREATE TEMP TABLE deep_qa_action_ids ON COMMIT DROP AS
SELECT a.marker, a.source_facility, a.output_semi, p.id
FROM deep_qa_action a
JOIN processingaction p ON p.company_id = a.owner_company AND p.publictimelinelabel = a.marker AND p.type = a.kind
    AND p.inputsemiproduct_id = a.input_semi AND p.qrcodeforfinalproduct_id IS NOT DISTINCT FROM a.qr_product
    AND NOT p.finalproductaction
JOIN processingactiontranslation t ON t.processingaction_id = p.id AND t.language = 'EN' AND t.name = a.marker;
SELECT id AS action_processing FROM deep_qa_action_ids WHERE marker = 'VNQA-A-PROCESS' \gset
SELECT id AS action_transfer FROM deep_qa_action_ids WHERE marker = 'VNQA-A-TRANSFER' \gset
SELECT id AS action_quote FROM deep_qa_action_ids WHERE marker = 'VNQA-A-QUOTE' \gset
SELECT id AS action_qr FROM deep_qa_action_ids WHERE marker = 'VNQA-A-QR' \gset
SELECT id AS action_x_quote FROM deep_qa_action_ids WHERE marker = 'VNQA-X-QUOTE' \gset
SELECT id AS action_x_qr FROM deep_qa_action_ids WHERE marker = 'VNQA-X-QR' \gset

INSERT INTO processingactionfacility (processingaction_id, facility_id)
SELECT a.id, a.source_facility FROM deep_qa_action_ids a
WHERE NOT EXISTS (SELECT FROM processingactionfacility p WHERE p.processingaction_id = a.id AND p.facility_id = a.source_facility);
INSERT INTO processingactionvaluechain (processingaction_id, valuechain_id)
SELECT a.id, :chain FROM deep_qa_action_ids a
WHERE NOT EXISTS (SELECT FROM processingactionvaluechain p WHERE p.processingaction_id = a.id AND p.valuechain_id = :chain);
INSERT INTO processingactionoutputsemiproduct (processingaction_id, outputsemiproduct_id, repackedoutput)
SELECT a.id, a.output_semi, false FROM deep_qa_action_ids a
WHERE NOT EXISTS (SELECT FROM processingactionoutputsemiproduct p WHERE p.processingaction_id = a.id AND p.outputsemiproduct_id = a.output_semi);

-- Do not accept a preexisting conflicting association, status or action shape.
SELECT
    (SELECT count(*) FROM productcompany WHERE product_id = :product_a) = 2
    AND (SELECT count(*) FROM productcompany WHERE product_id = :product_a
          AND ((company_id = :company_a AND type = 'OWNER') OR (company_id = :company_x AND type = 'EXPORTER'))) = 2
    AND NOT EXISTS (
        SELECT FROM productcompany b JOIN productcompany a USING (product_id)
        WHERE b.company_id = :company_b AND a.company_id = :company_a)
    AND NOT EXISTS (
        SELECT FROM deep_qa_account a JOIN "User" u ON u.email = a.email
        WHERE u.role IS DISTINCT FROM a.role OR u.status IS DISTINCT FROM a.status
           OR (SELECT count(*) FROM companyuser m WHERE m.user_id = u.id) <> a.member::int
           OR (a.member AND NOT EXISTS (
               SELECT FROM companyuser m WHERE m.user_id = u.id AND m.company_id = :company_a AND m.role = 'COMPANY_USER')))
    AND (SELECT count(*) FROM processingactionoutputsemiproduct o JOIN deep_qa_action_ids a ON a.id = o.processingaction_id)
        = (SELECT count(*) FROM deep_qa_action)
    AND (SELECT count(*) FROM usercustomerlocation WHERE pinname IN ('VNQA-F-X01', 'VNQA-F-B01')) = 2
    AS fixture_valid
\gset
\if :fixture_valid
\else
    DO $$ BEGIN RAISE EXCEPTION 'Conflicting deep QA fixture'; END $$;
\endif

\if :rehearsal
    ROLLBACK;
\else
    COMMIT;
    SELECT json_build_object(
        'company_a', :company_a, 'company_x', :company_x, 'company_b', :company_b,
        'company_registered', :company_registered, 'company_deactivated', :company_deactivated,
        'country_vn', :country_vn, 'currency_vnd', :currency_vnd, 'product_type_coffee', :product_type_coffee,
        'unit_kg', :unit_kg, 'facility_type_storage', :facility_type_storage,
        'chain', :chain, 'chain_disabled', :chain_disabled, 'semi_green', :semi_green, 'semi_roasted', :semi_roasted,
        'facility_a_depot', :facility_a_depot, 'facility_a_store', :facility_a_store, 'facility_x_receive', :facility_x_receive,
        'farmer_a', :farmer_a, 'farmer_b', :farmer_b, 'farmer_x', :farmer_x, 'plot_a', :plot_a, 'baseline_lot_a', :baseline_lot_a,
        'product_a', :product_a, 'final_product_a', :final_product_a, 'customer_a', :customer_a,
        'action_processing', :action_processing, 'action_transfer', :action_transfer, 'action_quote', :action_quote, 'action_qr', :action_qr,
        'action_x_quote', :action_x_quote, 'action_x_qr', :action_x_qr,
        'users', (SELECT json_object_agg(split_part(u.email, '@', 1), u.id) FROM "User" u
                  WHERE u.email IN (
                    'system-admin@inatrace.test', 'regional-admin@inatrace.test', 'company-admin@inatrace.test',
                    'cooperative@inatrace.test', 'exporter@inatrace.test', 'buyer@inatrace.test',
                    'manager@inatrace.test', 'accountant@inatrace.test',
                    'qa-system-global@inatrace.test', 'qa-no-company@inatrace.test', 'qa-unconfirmed@inatrace.test',
                    'qa-confirmed@inatrace.test', 'qa-deactivated@inatrace.test')));
\endif
