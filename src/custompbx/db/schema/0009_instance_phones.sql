DO $$
DECLARE
    unique_login name;
BEGIN
    FOR unique_login IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a ON c.conrelid = a.attrelid AND c.conkey = ARRAY[a.attnum]
        WHERE c.conrelid = 'web_users'::regclass AND c.contype = 'u' AND a.attname = 'login'
    LOOP
        EXECUTE 'ALTER TABLE web_users DROP CONSTRAINT ' || quote_ident(unique_login);
    END LOOP;
END $$;

CREATE UNIQUE INDEX web_users_instance_login_idx ON web_users(instance_id, login);

ALTER TABLE web_user_instance_access
    ADD COLUMN phone_user_id BIGINT REFERENCES web_users(id) ON DELETE SET NULL;
