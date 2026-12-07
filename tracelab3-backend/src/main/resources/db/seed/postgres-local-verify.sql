\set ON_ERROR_STOP on
\encoding UTF8

SELECT current_database(), current_user, current_setting('server_version') AS server_version,
       current_setting('server_encoding') AS server_encoding;
SELECT extname FROM pg_extension WHERE extname IN ('unaccent', 'pgcrypto') ORDER BY extname;
SELECT count(*) FILTER (WHERE success) AS applied, count(*) FILTER (WHERE NOT success) AS failed
FROM schema_version;

SELECT u.email, u.role AS system_role, cu.role AS company_role, c.abbreviation AS company,
       u.status, split_part(u.password, '$', 3) AS bcrypt_cost
FROM "User" u JOIN companyuser cu ON cu.user_id = u.id
JOIN company c ON c.id = cu.company_id
WHERE u.email LIKE '%@inatrace.test' AND c.abbreviation LIKE 'VNDEMO-%'
ORDER BY u.email;

SELECT v.name, count(c.id) AS companies, string_agg(c.abbreviation, ', ' ORDER BY c.abbreviation) AS members
FROM valuechain v JOIN companyvaluechain cv ON cv.valuechain_id = v.id
JOIN company c ON cv.company_id = c.id
WHERE v.name = 'Cà phê Bền vững Việt Nam' AND c.abbreviation LIKE 'VNDEMO-%'
GROUP BY v.id;

SELECT f.farmercompanyinternalid, f.surname, f.name, l.address_city, p.plotname, p.size, p.unit,
       count(pc.id) AS coordinate_count
FROM usercustomer f LEFT JOIN plot p ON p.farmer_id = f.id AND p.plotname = 'VNDEMO-P01'
LEFT JOIN usercustomerlocation l ON l.id = f.usercustomerlocation_id
LEFT JOIN plotcoordinate pc ON pc.plot_id = p.id
WHERE f.farmercompanyinternalid IN ('VNDEMO-F01', 'VNDEMO-F02')
GROUP BY f.id, p.id, l.id ORDER BY f.farmercompanyinternalid;

SELECT s.identifier, s.ordertype, s.totalquantity, s.availablequantity, mu.label AS unit,
       s.currency, f.farmercompanyinternalid, c.abbreviation AS company, t.name AS semi_product
FROM stockorder s JOIN company c ON s.company_id = c.id
JOIN usercustomer f ON f.id = s.producerusercustomer_id
JOIN measureunittype mu ON mu.id = s.measurementunittype_id
LEFT JOIN semiproducttranslation t ON t.semiproduct_id = s.semiproduct_id AND t.language = 'EN'
WHERE s.identifier = 'VNDEMO-LOT-001';
