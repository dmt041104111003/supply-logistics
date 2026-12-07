package com.abelium.inatrace.db.entities;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.testcontainers.mysql.MySQLContainer;

import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.sql.SQLException;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertEquals;

class FarmerImportDecisionMigrationTest {
    @Test
    void migrationCreatesAnIdempotentTableAndEnforcesUniqueDecisions() throws Exception {
        String sql = new ClassPathResource("db/migrations/mysql/V2026_11_06_12_00__Create_Farmer_Import_Decision.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        try (var mysql = new MySQLContainer("mysql:8.4.11")
                .withUrlParam("allowPublicKeyRetrieval", "true").withUrlParam("useSSL", "false")) {
            mysql.start();
            try (var connection = DriverManager.getConnection(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword());
                 var statement = connection.createStatement()) {
                statement.execute("CREATE TABLE Company (id BIGINT PRIMARY KEY)");
                statement.execute("CREATE TABLE Document (id BIGINT PRIMARY KEY)");
                statement.execute("INSERT INTO Company VALUES (1)");
                statement.execute("INSERT INTO Document VALUES (2), (3)");
                statement.execute(sql);
                statement.execute(sql);
                statement.executeUpdate("INSERT INTO FarmerImportDecision (companyId, documentId, selectionKey) VALUES (1, 2, 'key')");
                SQLException duplicate = assertThrows(SQLException.class, () -> statement.executeUpdate(
                        "INSERT INTO FarmerImportDecision (companyId, documentId, selectionKey) VALUES (1, 2, 'key')"));
                assertEquals(1062, duplicate.getErrorCode(), "Expected a MySQL duplicate-key violation");
                statement.executeUpdate("INSERT INTO FarmerImportDecision (companyId, documentId, selectionKey) VALUES (1, 3, 'key')");
                statement.executeUpdate("DELETE FROM Document WHERE id = 2");
                try (var rows = statement.executeQuery("SELECT COUNT(*) FROM FarmerImportDecision")) {
                    rows.next();
                    assertEquals(1, rows.getInt(1), "removing a document removes only its own decisions");
                }
            }
        }
    }
}
