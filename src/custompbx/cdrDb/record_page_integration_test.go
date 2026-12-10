//go:build integration

package cdrDb

import (
	"context"
	"custompbx/mainStruct"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCDRRecordPages(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	const table = "cdr_record_page_test"
	_, err = pool.Exec(ctx, `
		CREATE TABLE cdr_record_page_test
			(id bigint PRIMARY KEY, start_stamp timestamptz, caller_id_number text);
		INSERT INTO cdr_record_page_test VALUES
			(1, '2026-01-05 18:00:00+00', '1200'),
			(2, '2026-01-05 18:00:00+00', '1200'),
			(3, '2026-01-05 18:05:00+00', '1300');
	`)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(ctx, "DROP TABLE "+table); err != nil {
			t.Error(err)
		}
	})

	fields := []string{"id", "start_stamp", "caller_id_number"}
	filters := []mainStruct.Filter{
		{Field: "start_stamp", Operand: ">=", FieldValue: "2026-01-05T19:00:00+01:00"},
		{Field: "start_stamp", Operand: "<", FieldValue: "2026-01-05T19:05:00+01:00"},
	}
	for _, tc := range []struct {
		name   string
		offset int
		wantID int64
	}{
		{name: "first page", offset: 0, wantID: 2},
		{name: "equal timestamp", offset: 1, wantID: 1},
		{name: "empty page has total", offset: 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			conn, err := pool.Acquire(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Release()
			rows, total, err := selectCDRPage(ctx, conn, table, fields, 1, tc.offset, filters, mainStruct.Order{})
			if err != nil || total != 2 {
				t.Fatalf("got total %d, error %v", total, err)
			}
			if tc.wantID == 0 {
				if len(rows) != 0 {
					t.Fatalf("expected an empty page, got %v", rows)
				}
			} else if len(rows) != 1 || rows[0]["id"] != tc.wantID || rows[0]["total"] != int64(2) {
				t.Fatalf("expected row %d and legacy count, got %v", tc.wantID, rows)
			}
		})
	}
}
