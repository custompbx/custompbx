ALTER TABLE fs_instances
    ADD COLUMN display_name VARCHAR(80) NOT NULL DEFAULT '',
    ADD COLUMN accent VARCHAR(8) NOT NULL DEFAULT ''
        CHECK (accent IN ('', 'blue', 'teal', 'plum'));

CREATE TABLE web_user_instance_access (
    user_id BIGINT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
    instance_id BIGINT NOT NULL REFERENCES fs_instances(id) ON DELETE CASCADE,
    group_id INTEGER NOT NULL CHECK (group_id IN (1, 2, 3)),
    PRIMARY KEY (user_id, instance_id)
);

CREATE INDEX web_user_instance_access_instance_idx
    ON web_user_instance_access(instance_id);
