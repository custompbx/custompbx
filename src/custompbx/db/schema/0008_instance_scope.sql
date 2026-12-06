ALTER TABLE web_user_instance_access ADD COLUMN read_only BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE agents ADD COLUMN pbx_instance_id BIGINT REFERENCES fs_instances(id)
    DEFAULT NULLIF(current_setting('custompbx.instance_id', true), '')::bigint;
ALTER TABLE tiers ADD COLUMN pbx_instance_id BIGINT REFERENCES fs_instances(id)
    DEFAULT NULLIF(current_setting('custompbx.instance_id', true), '')::bigint;
ALTER TABLE members ADD COLUMN pbx_instance_id BIGINT REFERENCES fs_instances(id)
    DEFAULT NULLIF(current_setting('custompbx.instance_id', true), '')::bigint;

WITH owner AS (SELECT min(id) AS id FROM fs_instances HAVING count(*) = 1)
UPDATE agents SET pbx_instance_id = owner.id FROM owner WHERE pbx_instance_id IS NULL;
WITH owner AS (SELECT min(id) AS id FROM fs_instances HAVING count(*) = 1)
UPDATE tiers SET pbx_instance_id = owner.id FROM owner WHERE pbx_instance_id IS NULL;
WITH owner AS (SELECT min(id) AS id FROM fs_instances HAVING count(*) = 1)
UPDATE members SET pbx_instance_id = owner.id FROM owner WHERE pbx_instance_id IS NULL;

CREATE INDEX agents_pbx_instance_idx ON agents(pbx_instance_id);
CREATE INDEX tiers_pbx_instance_idx ON tiers(pbx_instance_id);
CREATE INDEX members_pbx_instance_idx ON members(pbx_instance_id);
