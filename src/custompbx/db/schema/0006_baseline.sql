-- Version 6. Baseline for tables previously created during application startup.

-- Definitions match the current models after migrations 1 through 5.

-- Directory and FreeSWITCH configuration

CREATE TABLE IF NOT EXISTS directory_domains (
    parent_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_parameters (
    parent_id bigint NOT NULL REFERENCES directory_domains (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_variables (
    parent_id bigint NOT NULL REFERENCES directory_domains (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_users (
    parent_id bigint NOT NULL REFERENCES directory_domains (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    cache INTEGER NOT NULL,
    cidr VARCHAR NOT NULL,
    number_alias VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_user_parameters (
    parent_id bigint NOT NULL REFERENCES directory_domain_users (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_user_variables (
    parent_id bigint NOT NULL REFERENCES directory_domain_users (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_user_gateways (
    parent_id bigint NOT NULL REFERENCES directory_domain_users (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_user_gateway_parameters (
    parent_id bigint NOT NULL REFERENCES directory_domain_user_gateways (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_user_gateway_variables (
    parent_id bigint NOT NULL REFERENCES directory_domain_user_gateways (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    value VARCHAR NOT NULL,
    direction VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_groups (
    parent_id bigint NOT NULL REFERENCES directory_domains (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS directory_domain_group_users (
    parent_id bigint NOT NULL REFERENCES directory_domain_groups (id) ON DELETE CASCADE,
    user_id bigint NOT NULL REFERENCES directory_domain_users (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    type VARCHAR NOT NULL DEFAULT 'pointer',
    description VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS configurations_list (
    parent_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    unloadable BOOLEAN NOT NULL DEFAULT FALSE,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_post_switch_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_post_switch_cli_keybindings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    key_name VARCHAR NOT NULL,
    key_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (key_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_post_switch_default_ptimes (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    codec_name VARCHAR NOT NULL,
    codec_ptime VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (codec_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_acl_lists (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    list_name VARCHAR NOT NULL,
    list_default VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (list_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_acl_nodes (
    parent_id bigint NOT NULL REFERENCES config_acl_lists (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    node_type VARCHAR NOT NULL,
    cidr VARCHAR NOT NULL,
    domain VARCHAR NOT NULL,
    description VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS config_alsa_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_amr_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_amrwb_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_avmd_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_callcenter_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_callcenter_queues (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    queue_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (queue_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_callcenter_queue_parameters (
    parent_id bigint NOT NULL REFERENCES config_callcenter_queues (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS agents (
    id SERIAL NOT NULL PRIMARY KEY,
    name VARCHAR NOT NULL,
    type VARCHAR NOT NULL,
    system VARCHAR NOT NULL DEFAULT 'single_box',
    instance_id VARCHAR NOT NULL DEFAULT 'single_box',
    uuid VARCHAR,
    contact VARCHAR,
    status VARCHAR NOT NULL,
    state VARCHAR NOT NULL,
    max_no_answer BIGINT,
    wrap_up_time BIGINT,
    reject_delay_time BIGINT,
    busy_delay_time BIGINT,
    no_answer_delay_time BIGINT,
    last_bridge_start BIGINT,
    last_bridge_end BIGINT,
    last_offered_call BIGINT,
    last_status_change BIGINT,
    no_answer_count BIGINT,
    calls_answered BIGINT,
    talk_time BIGINT,
    ready_time BIGINT,
    external_calls_count BIGINT
);

CREATE TABLE IF NOT EXISTS tiers (
    id SERIAL NOT NULL PRIMARY KEY,
    agent VARCHAR NOT NULL,
    queue VARCHAR NOT NULL,
    level BIGINT NOT NULL,
    position BIGINT NOT NULL,
    state VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
    uuid VARCHAR NOT NULL,
    queue VARCHAR NOT NULL,
    instance_id VARCHAR NOT NULL,
    session_uuid VARCHAR NOT NULL,
    cid_number VARCHAR NOT NULL,
    cid_name VARCHAR NOT NULL,
    system_epoch BIGINT NOT NULL,
    joined_epoch BIGINT NOT NULL,
    rejoined_epoch BIGINT NOT NULL,
    bridge_epoch BIGINT NOT NULL,
    abandoned_epoch BIGINT NOT NULL,
    base_score BIGINT NOT NULL,
    skill_score BIGINT NOT NULL,
    serving_agent VARCHAR NOT NULL,
    serving_system VARCHAR NOT NULL,
    state VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS config_cdrmongodb_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_cdr_pg_csv_setting (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_cdr_pg_csv_schema (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    var VARCHAR NOT NULL,
    column_name VARCHAR NOT NULL,
    quote VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (var, parent_id)
);

ALTER TABLE config_cdr_pg_csv_schema ALTER COLUMN quote SET DEFAULT '';

CREATE TABLE IF NOT EXISTS config_cespal_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_cidlookup_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_advertise_rooms (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    room_name VARCHAR NOT NULL,
    room_status VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (room_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_caller_control_groups (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    group_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (group_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_caller_control_group_controls (
    parent_id bigint NOT NULL REFERENCES config_conference_caller_control_groups (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    control_action VARCHAR NOT NULL,
    control_digits VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (control_action, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    profile_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (profile_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_chat_permission_profile_users (
    parent_id bigint NOT NULL REFERENCES config_conference_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    user_name VARCHAR NOT NULL,
    user_commands VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (user_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    profile_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (profile_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_profile_parameters (
    parent_id bigint NOT NULL REFERENCES config_conference_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_layouts (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    layout_name VARCHAR NOT NULL,
    auto_3d_position VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (layout_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_layout_images (
    parent_id bigint NOT NULL REFERENCES config_conference_layouts (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    image_x VARCHAR NOT NULL,
    image_y VARCHAR NOT NULL,
    image_scale VARCHAR NOT NULL,
    image_floor VARCHAR NOT NULL,
    image_floor_only VARCHAR NOT NULL,
    image_hscale VARCHAR NOT NULL,
    image_overlap VARCHAR NOT NULL,
    image_reservation_id VARCHAR NOT NULL,
    image_zoom VARCHAR NOT NULL,
    description VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS config_conference_layouts_groups (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_conference_layouts_group_layouts (
    parent_id bigint NOT NULL REFERENCES config_conference_layouts_groups (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    layout_body VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (layout_body, parent_id)
);

CREATE TABLE IF NOT EXISTS config_curl_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_db_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_dialplandirectory_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_directory_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_directory_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_directory_profile_parameters (
    parent_id bigint NOT NULL REFERENCES config_directory_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_distributor_lists (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    list_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (list_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_distributor_list_nodes (
    parent_id bigint NOT NULL REFERENCES config_distributor_lists (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    node_name VARCHAR NOT NULL,
    node_weight VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (node_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_easyroute_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_erlangevent_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_eventmulticast_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_fax_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_fifo_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_fifo_fifos (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    importance VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_fifo_fifo_members (
    parent_id bigint NOT NULL REFERENCES config_fifo_fifos (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    timeout VARCHAR NOT NULL,
    simo VARCHAR NOT NULL,
    lag VARCHAR NOT NULL,
    body VARCHAR NOT NULL,
    description VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS config_httpcache_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_httpcache_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_httpcache_profile_awss3 (
    parent_id bigint NOT NULL REFERENCES config_httpcache_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    access_key_id VARCHAR NOT NULL,
    secret_access_key VARCHAR NOT NULL,
    base_domain VARCHAR NOT NULL,
    region VARCHAR NOT NULL,
    expires BIGINT NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (parent_id)
);

CREATE TABLE IF NOT EXISTS config_httpcache_profile_azureblob (
    parent_id bigint NOT NULL REFERENCES config_httpcache_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    secret_access_key VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (parent_id)
);

CREATE TABLE IF NOT EXISTS config_httpcache_profile_domains (
    parent_id bigint NOT NULL REFERENCES config_httpcache_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_lcr_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_lcr_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_lcr_profile_parameters (
    parent_id bigint NOT NULL REFERENCES config_lcr_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_lua_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_memcache_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_mongo_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_msrp_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_nibblebill_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_odbc_cdr_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_odbc_cdr_tables (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    log_leg VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_odbc_cdr_tables_fields (
    parent_id bigint NOT NULL REFERENCES config_odbc_cdr_tables (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    chan_var_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_opal_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_opal_listeners (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_opal_listener_params (
    parent_id bigint NOT NULL REFERENCES config_opal_listeners (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_opus_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_oreka_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_osp_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_osp_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_osp_profile_params (
    parent_id bigint NOT NULL REFERENCES config_osp_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_perl_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_pocketsphinx_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_post_load_modules (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    module_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (module_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_python_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_redis_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sangomacodec_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_shout_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sndfile_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_global_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_profile_parameters (
    parent_id bigint NOT NULL REFERENCES config_sofia_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_profile_aliases (
    parent_id bigint NOT NULL REFERENCES config_sofia_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_profile_domains (
    parent_id bigint NOT NULL REFERENCES config_sofia_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    alias BOOLEAN NOT NULL,
    parse BOOLEAN NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_profile_gateways (
    parent_id bigint NOT NULL REFERENCES config_sofia_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_profile_gateway_params (
    parent_id bigint NOT NULL REFERENCES config_sofia_profile_gateways (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_sofia_profile_gateway_vars (
    parent_id bigint NOT NULL REFERENCES config_sofia_profile_gateways (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    var_name VARCHAR NOT NULL,
    var_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (var_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_unicall_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_unicall_spans (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    span_id VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (span_id, parent_id)
);

CREATE TABLE IF NOT EXISTS config_unicall_span_params (
    parent_id bigint NOT NULL REFERENCES config_unicall_spans (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_verto_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_verto_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_verto_profile_parameters (
    parent_id bigint NOT NULL REFERENCES config_verto_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    secure VARCHAR NOT NULL DEFAULT '',
    description VARCHAR NOT NULL,
    UNIQUE (param_name, secure, parent_id)
);

CREATE TABLE IF NOT EXISTS config_voicemail_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_voicemail_profiles (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    profile_name VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (profile_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_voicemail_profile_parameters (
    parent_id bigint NOT NULL REFERENCES config_voicemail_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_voicemail_profile_email_parameters (
    parent_id bigint NOT NULL REFERENCES config_voicemail_profiles (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_xmlcdr_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_xmlrpc_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_zeroconf_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS config_ttscommandline_settings (
    parent_id bigint NOT NULL REFERENCES configurations_list (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    description VARCHAR NOT NULL,
    UNIQUE (param_name, parent_id)
);

-- Dialplan

CREATE TABLE IF NOT EXISTS dialplan_contexts (
    id serial NOT NULL PRIMARY KEY,
    name VARCHAR,
    instance_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE(name, instance_id)
);

CREATE TABLE IF NOT EXISTS dialplan_extensions (
    id serial NOT NULL PRIMARY KEY,
    position integer NOT NULL,
    context_id bigint NOT NULL REFERENCES dialplan_contexts (id) ON DELETE CASCADE,
    name VARCHAR,
    continue VARCHAR,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (context_id, name),
    UNIQUE (context_id, position)
);

CREATE TABLE IF NOT EXISTS dialplan_conditions (
    id serial NOT NULL PRIMARY KEY,
    position integer NOT NULL,
    extension_id bigint NOT NULL REFERENCES dialplan_extensions (id) ON DELETE CASCADE,
    break VARCHAR,
    field VARCHAR,
    expression VARCHAR,
    hour VARCHAR,
    mday VARCHAR,
    mon VARCHAR,
    mweek VARCHAR,
    wday VARCHAR,
    date_time VARCHAR,
    time_of_day VARCHAR,
    year VARCHAR,
    minute VARCHAR,
    week VARCHAR,
    yday VARCHAR,
    minday VARCHAR,
    tz_offset VARCHAR,
    dst VARCHAR,
    regex VARCHAR,
    enabled BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS dialplan_regexes (
    id serial NOT NULL PRIMARY KEY,
    condition_id bigint NOT NULL REFERENCES dialplan_conditions (id) ON DELETE CASCADE,
    field VARCHAR,
    expression VARCHAR,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (id)
);

CREATE TABLE IF NOT EXISTS dialplan_actions (
    id serial NOT NULL PRIMARY KEY,
    position integer NOT NULL,
    condition_id bigint NOT NULL REFERENCES dialplan_conditions (id) ON DELETE CASCADE,
    application VARCHAR,
    data VARCHAR,
    inline BOOLEAN DEFAULT FALSE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (id, position)
);

CREATE TABLE IF NOT EXISTS dialplan_antiactions (
    id serial NOT NULL PRIMARY KEY,
    position integer NOT NULL,
    condition_id bigint NOT NULL REFERENCES dialplan_conditions (id) ON DELETE CASCADE,
    application VARCHAR,
    data VARCHAR,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (condition_id, position)
);

CREATE TABLE IF NOT EXISTS dialplan_settings (
    id serial NOT NULL PRIMARY KEY,
    name VARCHAR,
    value VARCHAR,
    instance_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE(name, instance_id)
);

-- Web users and captured records

CREATE TABLE IF NOT EXISTS web_users (
    id serial NOT NULL PRIMARY KEY,
    login VARCHAR UNIQUE,
    group_id INTEGER NOT NULL DEFAULT 0,
    sip_id BIGINT REFERENCES directory_domain_users (id) ON DELETE SET NULL,
    webrtc_lib VARCHAR DEFAULT 'sipjs',
    ws VARCHAR DEFAULT '',
    verto_ws VARCHAR DEFAULT '',
    stun VARCHAR DEFAULT '',
    key VARCHAR,
    lang INTEGER DEFAULT 0,
    locale VARCHAR(16) NOT NULL DEFAULT 'en',
    avatar TEXT DEFAULT '',
    avatar_format VARCHAR DEFAULT '',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    instance_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS web_users_tokens (
    id serial NOT NULL PRIMARY KEY,
    user_id BIGINT REFERENCES web_users (id) ON DELETE CASCADE,
    token VARCHAR,
    token_hash CHAR(64),
    created TIMESTAMP DEFAULT now(),
    expires_at TIMESTAMP,
    last_used TIMESTAMP,
    purpose VARCHAR DEFAULT 'gui',
    UNIQUE (user_id, token),
    CONSTRAINT web_users_tokens_hash_idx UNIQUE (token_hash)
);

CREATE TABLE IF NOT EXISTS global_variables (
    id serial NOT NULL PRIMARY KEY,
    variable_name VARCHAR,
    variable_value VARCHAR,
    variable_type VARCHAR,
    instance_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE,
    dynamic BOOLEAN NOT NULL DEFAULT FALSE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    position integer NOT NULL,
    UNIQUE(variable_name, instance_id)
);

CREATE TABLE IF NOT EXISTS freeswitch_logs (
    created TIMESTAMP DEFAULT now(),
    log_file VARCHAR,
    log_func VARCHAR,
    log_line INTEGER,
    log_level INTEGER,
    text_channel INTEGER,
    user_data VARCHAR,
    body VARCHAR,
    instance_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS x_log_created ON freeswitch_logs(
created
);

CREATE TABLE IF NOT EXISTS hep_packets (
    hep_timestamp TIMESTAMP,
    hep_sid VARCHAR,
    hep_node_name VARCHAR,
    hep_proto_string VARCHAR,
    hep_cid VARCHAR,
    hep_payload VARCHAR,
    hep_node_pw VARCHAR,
    hep_dst_ip VARCHAR,
    hep_src_ip VARCHAR,
    hep_vlan INTEGER,
    hep_node_id INTEGER,
    hep_proto_type INTEGER,
    hep_t_msec INTEGER,
    hep_t_sec INTEGER,
    hep_dst_port INTEGER,
    hep_src_port INTEGER,
    hep_protocol INTEGER,
    hep_version INTEGER,
    sip_state VARCHAR,
    sip_msg VARCHAR,
    sip_body VARCHAR,
    sip_auth_val VARCHAR,
    sip_auth_user VARCHAR,
    sip_content_type VARCHAR,
    sip_from_user VARCHAR,
    sip_from_host VARCHAR,
    sip_from_tag VARCHAR,
    sip_organization VARCHAR,
    sip_max_forwards VARCHAR,
    sip_to_user VARCHAR,
    sip_to_host VARCHAR,
    sip_Content_Length VARCHAR,
    sip_to_tag VARCHAR,
    sip_contact_val VARCHAR,
    sip_contact_user VARCHAR,
    sip_contact_host VARCHAR,
    sip_call_id VARCHAR,
    sip_xcall_id VARCHAR,
    sip_cseq_method VARCHAR,
    sip_cseq_val VARCHAR,
    sip_reason_val VARCHAR,
    sip_rtpstat_val VARCHAR,
    sip_via_one VARCHAR,
    sip_viaone_branch VARCHAR,
    sip_privacy VARCHAR,
    sip_remote_partyid_val VARCHAR,
    sip_diversion_val VARCHAR,
    sip_passertedid_val VARCHAR,
    sip_pai_user VARCHAR,
    sip_pai_host VARCHAR,
    sip_user_agent VARCHAR,
    sip_server VARCHAR,
    sip_uri_host VARCHAR,
    sip_uri_raw VARCHAR,
    sip_uri_user VARCHAR,
    sip_first_method VARCHAR,
    sip_first_resp VARCHAR,
    sip_first_resp_text VARCHAR,
    sip_hdr VARCHAR,
    sip_hdrv VARCHAR,
    sip_contact_port integer,
    instance_id bigint NOT NULL REFERENCES fs_instances (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS x_hep_timestamp ON hep_packets(
hep_timestamp
);

CREATE INDEX IF NOT EXISTS x_hep_sip_call_id ON hep_packets(sip_call_id);

CREATE INDEX IF NOT EXISTS x_hep_sip_from_user ON hep_packets(sip_from_user);

CREATE INDEX IF NOT EXISTS x_hep_sip_from_host ON hep_packets(sip_from_host);

CREATE INDEX IF NOT EXISTS x_hep_sip_uri_user ON hep_packets(sip_uri_user);

CREATE INDEX IF NOT EXISTS x_hep_sip_first_method ON hep_packets(sip_first_method);

-- WebRTC services and directory templates

CREATE TABLE IF NOT EXISTS conversation_rooms (
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    title VARCHAR NOT NULL,
    UNIQUE (title)
);

CREATE TABLE IF NOT EXISTS conversation_room_participants (
    user_id bigint NOT NULL REFERENCES web_users (id) ON DELETE CASCADE,
    room_id bigint NOT NULL REFERENCES conversation_rooms (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    position BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (user_id, room_id)
);

CREATE TABLE IF NOT EXISTS conversation_room_messages (
    conversation_room_participant_id bigint NOT NULL REFERENCES conversation_room_participants (id) ON DELETE CASCADE,
    conversation_room_id bigint NOT NULL REFERENCES conversation_rooms (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    created_at TIMESTAMP NOT NULL,
    deleted_at TIMESTAMP NOT NULL,
    text VARCHAR NOT NULL,
    UNIQUE (conversation_room_participant_id, conversation_room_id)
);

CREATE INDEX IF NOT EXISTS idx_conversation_room_messages_created_at ON conversation_room_messages(created_at);

CREATE INDEX IF NOT EXISTS idx_conversation_room_messages_deleted_at ON conversation_room_messages(deleted_at);

CREATE TABLE IF NOT EXISTS conversation_private_messages (
    sender_id bigint NOT NULL REFERENCES web_users (id) ON DELETE CASCADE,
    receiver_id bigint NOT NULL REFERENCES web_users (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    created_at TIMESTAMP NOT NULL,
    deleted_at TIMESTAMP NOT NULL,
    text VARCHAR NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_conversation_private_messages_created_at ON conversation_private_messages(created_at);

CREATE INDEX IF NOT EXISTS idx_conversation_private_messages_deleted_at ON conversation_private_messages(deleted_at);

CREATE TABLE IF NOT EXISTS conversation_private_calls (
    sender_id bigint NOT NULL REFERENCES web_users (id) ON DELETE CASCADE,
    receiver_id bigint NOT NULL REFERENCES web_users (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    created_at TIMESTAMP NOT NULL,
    deleted_at TIMESTAMP NOT NULL,
    duration INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_conversation_private_calls_created_at ON conversation_private_calls(created_at);

CREATE INDEX IF NOT EXISTS idx_conversation_private_calls_deleted_at ON conversation_private_calls(deleted_at);

CREATE TABLE IF NOT EXISTS conversation_private_call_messages (
    sender_id bigint NOT NULL REFERENCES web_users (id) ON DELETE CASCADE,
    receiver_id bigint NOT NULL REFERENCES web_users (id) ON DELETE CASCADE,
    call_id bigint NOT NULL REFERENCES conversation_private_calls (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    created_at TIMESTAMP NOT NULL,
    text VARCHAR NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_conversation_private_call_messages_created_at ON conversation_private_call_messages(created_at);

CREATE TABLE IF NOT EXISTS web_directory_users_templates (
    domain_id bigint NOT NULL REFERENCES directory_domains (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    name VARCHAR NOT NULL,
    cache INTEGER NOT NULL,
    cidr VARCHAR NOT NULL,
    number_alias VARCHAR NOT NULL,
    enabled BOOLEAN NOT NULL,
    directory_name VARCHAR NOT NULL,
    UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS web_directory_users_template_parameters (
    parent_id bigint NOT NULL REFERENCES web_directory_users_templates (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    enabled BOOLEAN NOT NULL,
    param_name VARCHAR NOT NULL,
    param_value VARCHAR NOT NULL,
    param_description VARCHAR NOT NULL,
    param_placeholder VARCHAR NOT NULL,
    param_editable BOOLEAN NOT NULL,
    param_show BOOLEAN NOT NULL,
    required BOOLEAN NOT NULL,
    UNIQUE (param_name, parent_id)
);

CREATE TABLE IF NOT EXISTS web_directory_users_template_variables (
    parent_id bigint NOT NULL REFERENCES web_directory_users_templates (id) ON DELETE CASCADE,
    id SERIAL NOT NULL PRIMARY KEY,
    enabled BOOLEAN NOT NULL,
    var_name VARCHAR NOT NULL,
    var_value VARCHAR NOT NULL,
    var_description VARCHAR NOT NULL,
    var_placeholder VARCHAR NOT NULL,
    var_editable BOOLEAN NOT NULL,
    var_show BOOLEAN NOT NULL,
    required BOOLEAN NOT NULL,
    UNIQUE (var_name, parent_id)
);
