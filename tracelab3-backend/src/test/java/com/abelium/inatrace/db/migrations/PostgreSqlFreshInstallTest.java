package com.abelium.inatrace.db.migrations;

import com.abelium.inatrace.INATraceBackendApplication;
import com.abelium.inatrace.support.TestVendor;
import jakarta.persistence.EntityManagerFactory;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.io.ClassPathResource;
import org.testcontainers.postgresql.PostgreSQLContainer;

import javax.sql.DataSource;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * PostgreSQL-only fresh install: the startup check creates the unaccent
 * extension, Hibernate creates the schema, Flyway applies the common and
 * PostgreSQL migrations, and a second boot validates the result.
 */
class PostgreSqlFreshInstallTest {

    private static final String LOCATIONS =
            "classpath:com/abelium/inatrace/db/migrations,classpath:/db/migrations/postgresql,classpath:/db/migrations/common";

    @TempDir
    Path temporaryDirectory;

    @Test
    @Timeout(300)
    void freshInstallAppliesMigrationsAndValidatesOnRestart() throws Exception {
        Assumptions.assumeFalse(TestVendor.isMySql(), "PostgreSQL-only fresh-install test");

        try (PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18")) {
            postgres.start();

            try (ConfigurableApplicationContext context = start(postgres, "update")) {
                DataSource dataSource = context.getBean(DataSource.class);
                assertEquals(98L, scalar(dataSource, "SELECT COUNT(*) FROM information_schema.tables "
                        + "WHERE table_schema='public' AND table_type='BASE TABLE'"));
                assertEquals(0L, scalar(dataSource, "SELECT COUNT(*) FROM schema_version WHERE success = false"));
                assertEquals(1L, scalar(dataSource, "SELECT COUNT(*) FROM information_schema.tables "
                        + "WHERE table_schema='public' AND table_name='User'"));
                assertPackagedCountries(dataSource);
                assertFarmerImportDecisionSchema(dataSource);
                assertEquals(1L, scalar(dataSource, "SELECT COUNT(*) FROM pg_indexes "
                        + "WHERE schemaname='public' AND indexname='idx_document_uploaded_by'"));
                assertEquals(1L, scalar(dataSource, "SELECT COUNT(*) FROM pg_indexes "
                        + "WHERE schemaname='public' AND indexname='idx_auth_token_expiration'"));
            }

            try (ConfigurableApplicationContext context = start(postgres, "validate")) {
                DataSource dataSource = context.getBean(DataSource.class);
                assertEquals("validate", context.getBean(EntityManagerFactory.class)
                        .getProperties().get("hibernate.hbm2ddl.auto"));
                assertEquals(0L, scalar(dataSource, "SELECT COUNT(*) FROM schema_version WHERE success = false"));
                assertFarmerImportDecisionSchema(dataSource);
            }
        }
    }

    private ConfigurableApplicationContext start(PostgreSQLContainer postgres, String ddlMode) {
        return new SpringApplicationBuilder(INATraceBackendApplication.class).run(
                "--spring.config.location=classpath:/application-test.properties",
                "--spring.profiles.active=test",
                "--server.port=0",
                "--spring.datasource.url=" + postgres.getJdbcUrl(),
                "--spring.datasource.username=" + postgres.getUsername(),
                "--spring.datasource.password=" + postgres.getPassword(),
                "--spring.datasource.hikari.minimum-idle=0",
                "--spring.datasource.hikari.maximum-pool-size=4",
                "--spring.jpa.hibernate.ddl-auto=" + ddlMode,
                "--spring.jpa.properties.hibernate.dialect=com.abelium.inatrace.configuration.CustomPostgreSQLDialect",
                "--spring.jpa.properties.hibernate.auto_quote_keyword=true",
                "--spring.flyway.locations=" + LOCATIONS,
                "--spring.flyway.fail-on-missing-locations=true",
                "--spring.flyway.out-of-order=true",
                "--INATrace.fileStorage.root=" + temporaryDirectory.resolve("storage"),
                "--INATrace.documents.root=" + temporaryDirectory.resolve("documents"));
    }

    private static void assertPackagedCountries(DataSource dataSource) throws Exception {
        Map<String, String> expected = new HashMap<>();
        var resource = new ClassPathResource("db/seed/countries.csv");
        try (var reader = new InputStreamReader(resource.getInputStream(), StandardCharsets.UTF_8);
             CSVParser rows = CSVFormat.DEFAULT.withIgnoreSurroundingSpaces(true).withFirstRecordAsHeader().parse(reader)) {
            for (CSVRecord row : rows) {
                assertNull(expected.put(row.get("Code"), row.get("Name")), "Duplicate packaged country code");
            }
        }
        assertEquals(249, expected.size());
        Map<String, String> actual = new HashMap<>();
        try (var connection = dataSource.getConnection(); var statement = connection.createStatement();
             var rows = statement.executeQuery("SELECT code, name FROM Country")) {
            while (rows.next()) {
                assertNull(actual.put(rows.getString(1), rows.getString(2)), "Duplicate seeded country code");
            }
        }
        assertEquals(expected, actual);
    }

    private static void assertFarmerImportDecisionSchema(DataSource dataSource) throws Exception {
        assertEquals(1L, scalar(dataSource, """
                SELECT count(*) FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'farmerimportdecision'
                  AND column_name = 'id' AND data_type = 'bigint' AND is_identity = 'YES'
                """), "Decision id must be generated");
        try (var connection = dataSource.getConnection()) {
            var metadata = connection.getMetaData();
            String catalog = connection.getCatalog();
            try (var rows = metadata.getPrimaryKeys(catalog, "public", "farmerimportdecision")) {
                assertTrue(rows.next(), "Decision primary key is missing");
                assertEquals("id", rows.getString("COLUMN_NAME"));
                assertFalse(rows.next(), "Decision primary key must contain only id");
            }

            Map<Short, String> uniqueColumns = new TreeMap<>();
            try (var rows = metadata.getIndexInfo(catalog, "public", "farmerimportdecision", true, false)) {
                while (rows.next()) {
                    if ("uk_farmer_import_decision".equals(rows.getString("INDEX_NAME"))) {
                        uniqueColumns.put(rows.getShort("ORDINAL_POSITION"), rows.getString("COLUMN_NAME"));
                    }
                }
            }
            assertEquals(List.of("companyid", "documentid", "selectionkey"), new ArrayList<>(uniqueColumns.values()));

            Set<String> references = new HashSet<>();
            try (var rows = metadata.getImportedKeys(catalog, "public", "farmerimportdecision")) {
                while (rows.next()) {
                    assertEquals(DatabaseMetaData.importedKeyCascade, rows.getShort("DELETE_RULE"),
                            rows.getString("FK_NAME"));
                    assertEquals("public", rows.getString("PKTABLE_SCHEM"));
                    references.add(rows.getString("FKCOLUMN_NAME") + " -> "
                            + rows.getString("PKTABLE_NAME") + "." + rows.getString("PKCOLUMN_NAME"));
                }
            }
            assertEquals(Set.of("companyid -> company.id", "documentid -> document.id"), references);
        }
    }

    private static long scalar(DataSource dataSource, String sql) throws Exception {
        try (Connection connection = dataSource.getConnection(); Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery(sql)) {
            assertTrue(result.next());
            return result.getLong(1);
        }
    }
}
