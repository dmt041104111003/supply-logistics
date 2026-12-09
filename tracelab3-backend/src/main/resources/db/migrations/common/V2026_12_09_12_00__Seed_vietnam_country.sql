-- Required reference for Vietnam-only farmer import and facility addresses.
-- Keep any existing name and coordinates unchanged.
INSERT INTO country (code, name, latitude, longitude)
SELECT 'VN', 'Việt Nam', 14.058324, 108.277199
WHERE NOT EXISTS (SELECT 1 FROM country WHERE code = 'VN');
