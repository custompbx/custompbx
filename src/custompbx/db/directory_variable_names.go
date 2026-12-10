package db

import "errors"

// GetDirectoryVariableNames returns names only, for the specified PBX instance.
func GetDirectoryVariableNames(instanceID int64) ([]string, error) {
	if db == nil {
		return nil, errors.New("database is not initialized")
	}
	rows, err := DataDB().Query(`
		SELECT variable.name
		FROM directory_domain_variables AS variable
		JOIN directory_domains AS domain ON domain.id = variable.parent_id
		WHERE domain.parent_id = $1
		UNION
		SELECT variable.name
		FROM directory_domain_user_variables AS variable
		JOIN directory_domain_users AS account ON account.id = variable.parent_id
		JOIN directory_domains AS domain ON domain.id = account.parent_id
		WHERE domain.parent_id = $1
		ORDER BY name
	`, instanceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	names := []string{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		names = append(names, name)
	}
	return names, rows.Err()
}
