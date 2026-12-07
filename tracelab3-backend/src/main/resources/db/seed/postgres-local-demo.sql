-- Run explicitly with psql after Flyway completes, on the dedicated local database only.
\set ON_ERROR_STOP on
\encoding UTF8
\getenv demo_password INATRACE_DEMO_PASSWORD

BEGIN;
SELECT pg_advisory_xact_lock(1427661901);

CREATE TEMP TABLE demo_company (slug text PRIMARY KEY, name text NOT NULL) ON COMMIT DROP;
INSERT INTO demo_company VALUES
    ('VNDEMO-COOP', 'Hợp tác xã Cà phê Cao Nguyên'),
    ('VNDEMO-EXPORT', 'Xuất khẩu Cà phê Tây Nguyên'),
    ('VNDEMO-BUYER', 'Rang xay Cà phê Việt');

INSERT INTO company (entityversion, abbreviation, name, status, headquarters_city, headquarters_country_id)
SELECT 0, d.slug, d.name, 'ACTIVE', 'Buôn Ma Thuột', (SELECT id FROM country WHERE code = 'VN')
FROM demo_company d
WHERE NOT EXISTS (SELECT FROM company c WHERE c.abbreviation = d.slug);

CREATE TEMP TABLE demo_account (
    email text PRIMARY KEY, name text, system_role text, company_slug text, company_role text
) ON COMMIT DROP;
INSERT INTO demo_account VALUES
    ('system-admin@inatrace.test', 'System Admin', 'SYSTEM_ADMIN', 'VNDEMO-COOP', 'COMPANY_ADMIN'),
    ('regional-admin@inatrace.test', 'Regional Admin', 'REGIONAL_ADMIN', 'VNDEMO-COOP', 'COMPANY_ADMIN'),
    ('company-admin@inatrace.test', 'Company Admin', 'USER', 'VNDEMO-COOP', 'COMPANY_ADMIN'),
    ('cooperative@inatrace.test', 'Cooperative User', 'USER', 'VNDEMO-COOP', 'COMPANY_USER'),
    ('exporter@inatrace.test', 'Exporter User', 'USER', 'VNDEMO-EXPORT', 'COMPANY_USER'),
    ('buyer@inatrace.test', 'Buyer User', 'USER', 'VNDEMO-BUYER', 'COMPANY_USER'),
    ('manager@inatrace.test', 'Manager', 'USER', 'VNDEMO-EXPORT', 'MANAGER'),
    ('accountant@inatrace.test', 'Accountant', 'USER', 'VNDEMO-BUYER', 'ACCOUNTANT');

INSERT INTO "User" (creationtimestamp, updatetimestamp, email, entityversion, language, name,
                    password, role, status, surname)
SELECT now(), now(), d.email, 0, 'EN', d.name, crypt(:'demo_password', gen_salt('bf', 10)),
       d.system_role, 'ACTIVE', 'Demo'
FROM demo_account d
WHERE NOT EXISTS (SELECT FROM "User" u WHERE u.email = d.email);

INSERT INTO companyuser (entityversion, role, company_id, user_id)
SELECT 0, d.company_role, c.id, u.id
FROM demo_account d
JOIN company c ON c.abbreviation = d.company_slug
JOIN "User" u ON u.email = d.email
WHERE NOT EXISTS (SELECT FROM companyuser cu WHERE cu.company_id = c.id AND cu.user_id = u.id);

SELECT id AS admin_id FROM "User" WHERE email = 'system-admin@inatrace.test' \gset
SELECT id AS coffee_id FROM producttype WHERE code = 'COFFEE' \gset
SELECT id AS kg_id FROM measureunittype WHERE code = 'WEIGHT_KG' \gset
SELECT id AS coop_id FROM company WHERE abbreviation = 'VNDEMO-COOP' \gset
SELECT id AS country_id FROM country WHERE code = 'VN' \gset
SELECT id AS storage_type_id FROM facilitytype WHERE code = 'STORAGE' \gset

INSERT INTO valuechain (creationtimestamp, updatetimestamp, description, entityversion, name,
                        valuechainstatus, "createdBy_id", producttype_id)
SELECT now(), now(), 'Dữ liệu giả lập phục vụ kiểm thử local.', 0, 'Cà phê Bền vững Việt Nam',
       'ENABLED', :admin_id, :coffee_id
WHERE NOT EXISTS (SELECT FROM valuechain WHERE name = 'Cà phê Bền vững Việt Nam');
SELECT id AS chain_id FROM valuechain WHERE name = 'Cà phê Bền vững Việt Nam' \gset

INSERT INTO companyvaluechain (company_id, valuechain_id)
SELECT c.id, :chain_id FROM company c JOIN demo_company d ON d.slug = c.abbreviation
WHERE NOT EXISTS (
    SELECT FROM companyvaluechain x WHERE x.company_id = c.id AND x.valuechain_id = :chain_id
);

INSERT INTO semiproduct (creationtimestamp, updatetimestamp, description, isbuyable,
                         issku, isskuendcustomer, name, measurementunittype_id)
SELECT now(), now(), 'Bán thành phẩm mẫu', true, false, false, 'Cà phê nhân VNDEMO', :kg_id
WHERE NOT EXISTS (SELECT FROM semiproduct WHERE name = 'Cà phê nhân VNDEMO');
SELECT id AS coffee_bean_id FROM semiproduct WHERE name = 'Cà phê nhân VNDEMO' \gset

INSERT INTO semiproducttranslation (language, entityversion, name, description, semiproduct_id)
SELECT 'EN', 0, 'Cà phê nhân VNDEMO', 'Vietnamese green coffee sample', :coffee_bean_id
WHERE NOT EXISTS (
    SELECT FROM semiproducttranslation WHERE semiproduct_id = :coffee_bean_id AND language = 'EN'
);

INSERT INTO valuechainsemiproduct (semiproduct_id, valuechain_id)
SELECT :coffee_bean_id, :chain_id
WHERE NOT EXISTS (
    SELECT FROM valuechainsemiproduct WHERE semiproduct_id = :coffee_bean_id AND valuechain_id = :chain_id
);
INSERT INTO valuechainmeasureunittype (measureunittype_id, valuechain_id)
SELECT :kg_id, :chain_id
WHERE NOT EXISTS (
    SELECT FROM valuechainmeasureunittype WHERE measureunittype_id = :kg_id AND valuechain_id = :chain_id
);

INSERT INTO facilitylocation (entityversion, pinname, address_city, address_country_id,
                              latitude, longitude, ispubliclyvisible)
SELECT 0, 'VNDEMO-DEPOT', 'Buôn Ma Thuột', :country_id, 12.665, 108.052, false
WHERE NOT EXISTS (SELECT FROM facilitylocation WHERE pinname = 'VNDEMO-DEPOT');
SELECT id AS depot_location_id FROM facilitylocation WHERE pinname = 'VNDEMO-DEPOT' \gset

INSERT INTO facility (creationtimestamp, updatetimestamp, entityversion, iscollectionfacility,
                      isdeactivated, ispublic, name, company_id, facilitylocation_id, facilitytype_id)
SELECT now(), now(), 0, true, false, false, 'Kho mẫu Cao Nguyên', :coop_id, :depot_location_id, :storage_type_id
WHERE NOT EXISTS (SELECT FROM facility WHERE company_id = :coop_id AND name = 'Kho mẫu Cao Nguyên');
SELECT id AS depot_id FROM facility WHERE company_id = :coop_id AND name = 'Kho mẫu Cao Nguyên' \gset

INSERT INTO facilityvaluechain (facility_id, valuechain_id)
SELECT :depot_id, :chain_id
WHERE NOT EXISTS (
    SELECT FROM facilityvaluechain WHERE facility_id = :depot_id AND valuechain_id = :chain_id
);
INSERT INTO facilitysemiproduct (creationtimestamp, updatetimestamp, entityversion, facility_id, semiproduct_id)
SELECT now(), now(), 0, :depot_id, :coffee_bean_id
WHERE NOT EXISTS (
    SELECT FROM facilitysemiproduct WHERE facility_id = :depot_id AND semiproduct_id = :coffee_bean_id
);

INSERT INTO usercustomer (company_id, farmercompanyinternalid, type, name, surname, gender, location,
                          farm_totalcultivatedarea, farm_areaunit, farm_organic)
SELECT :coop_id, farmer.code, 'FARMER', farmer.name, farmer.surname, farmer.gender, 'Đắk Lắk',
       farmer.area, 'ha', false
FROM (VALUES ('VNDEMO-F01', 'An', 'Nguyễn', 'FEMALE', 1.25),
             ('VNDEMO-F02', 'Minh', 'Trần', 'MALE', 0.90)) AS farmer(code, name, surname, gender, area)
WHERE NOT EXISTS (
    SELECT FROM usercustomer c WHERE c.company_id = :coop_id AND c.farmercompanyinternalid = farmer.code
);

-- The Farmers list renders the structured address, not the legacy location string.
INSERT INTO usercustomerlocation (entityversion, pinname, address_city, address_state,
                                  address_country_id, ispubliclyvisible)
SELECT 0, c.farmercompanyinternalid, 'Buôn Ma Thuột', 'Đắk Lắk', :country_id, false
FROM usercustomer c
WHERE c.company_id = :coop_id AND c.farmercompanyinternalid IN ('VNDEMO-F01', 'VNDEMO-F02')
  AND c.usercustomerlocation_id IS NULL
  AND NOT EXISTS (
      SELECT FROM usercustomerlocation l WHERE l.pinname = c.farmercompanyinternalid
  );
UPDATE usercustomer c SET usercustomerlocation_id = l.id
FROM usercustomerlocation l
WHERE c.company_id = :coop_id AND c.farmercompanyinternalid IN ('VNDEMO-F01', 'VNDEMO-F02')
  AND c.usercustomerlocation_id IS NULL AND l.pinname = c.farmercompanyinternalid;

INSERT INTO usercustomerproducttype (producttype_id, usercustomer_id)
SELECT :coffee_id, c.id FROM usercustomer c
WHERE c.company_id = :coop_id AND c.farmercompanyinternalid IN ('VNDEMO-F01', 'VNDEMO-F02')
  AND NOT EXISTS (
      SELECT FROM usercustomerproducttype x WHERE x.usercustomer_id = c.id AND x.producttype_id = :coffee_id
  );
SELECT id AS farmer_id FROM usercustomer
WHERE company_id = :coop_id AND farmercompanyinternalid = 'VNDEMO-F01' \gset

INSERT INTO plot (plotname, crop_id, numberofplants, unit, size, lastupdated, farmer_id)
SELECT 'VNDEMO-P01', :coffee_id, 950, 'ha', 1.25, now(), :farmer_id
WHERE NOT EXISTS (SELECT FROM plot WHERE farmer_id = :farmer_id AND plotname = 'VNDEMO-P01');
SELECT id AS plot_id FROM plot WHERE farmer_id = :farmer_id AND plotname = 'VNDEMO-P01' \gset

INSERT INTO plotcoordinate (latitude, longitude, plot_id)
SELECT p.latitude, p.longitude, :plot_id
FROM (VALUES (1, 12.66400, 108.05100), (2, 12.66400, 108.05200),
             (3, 12.66500, 108.05200), (4, 12.66500, 108.05100),
             (5, 12.66400, 108.05100)) AS p(position, latitude, longitude)
WHERE NOT EXISTS (SELECT FROM plotcoordinate WHERE plot_id = :plot_id)
ORDER BY p.position;

INSERT INTO stockorder (creationtimestamp, updatetimestamp, entityversion, identifier, internallotnumber,
                        orderid, ordertype, totalquantity, totalgrossquantity, fulfilledquantity,
                        availablequantity, priceperunit, currency, cost, paid, balance,
                        ispurchaseorder, isopenorder, isavailable, pricedeterminedlater,
                        productiondate, deliverytime, company_id, "createdBy_id", facility_id,
                        measurementunittype_id, producerusercustomer_id, semiproduct_id)
SELECT now(), now(), 0, 'VNDEMO-LOT-001', 'VNDEMO-LOT-001', 'VNDEMO-LOT-001',
       'PURCHASE_ORDER', 100, 100, 0, 100, 75000, 'VND', 7500000, 0, 7500000,
       true, false, true, false, DATE '2026-11-25', DATE '2026-11-26',
       :coop_id, :admin_id, :depot_id, :kg_id, :farmer_id, :coffee_bean_id
WHERE NOT EXISTS (SELECT FROM stockorder WHERE company_id = :coop_id AND identifier = 'VNDEMO-LOT-001');

COMMIT;
