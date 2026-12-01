package web

import (
	"context"
	"custompbx/daemonCache"
	"custompbx/mainStruct"
	"custompbx/webStruct"
	"database/sql"
	"errors"
	"log"
	"strings"

	"github.com/custompbx/customorm"
	"github.com/lib/pq"
)

const (
	defaultPageLimit = 250
	maxPageLimit     = 5000
	configPageLimit  = 25
	configMaxLimit   = 250

	errorCodeInvalidMessage         = "invalid_message"
	errorCodeInvalidRequest         = "invalid_request"
	errorCodeNotFound               = "not_found"
	errorCodeConflict               = "conflict"
	errorCodeUnknownEvent           = "unknown_event"
	errorCodeDependencyUnavailable  = "dependency_unavailable"
	errorCodeInternal               = "internal_error"
	errorCodeOperationFailed        = "operation_failed"
	errorCodeRequestTimeout         = "request_timeout"
	errorCodeAuthenticationFailed   = "authentication_failed"
	errorCodeLoginRateLimited       = "login_rate_limited"
	errorCodeAuthenticationRequired = "authentication_required"
	errorCodePermissionDenied       = "permission_denied"
)

type paginatedResult struct {
	Items interface{} `json:"items"`
	Total int64       `json:"total"`
}

func errorResponse(event, message string) webStruct.UserResponse {
	code, retryable := classifyOperationError(message)
	return codedErrorResponse(event, code, message, retryable)
}

func dependencyErrorResponse(event string, err error) webStruct.UserResponse {
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return codedErrorResponse(event, errorCodeRequestTimeout, "request timed out", false)
	case errors.Is(err, context.Canceled):
		return operationFailedResponse(event, "request canceled")
	}
	message := "dependency unavailable"
	if err != nil {
		message = err.Error()
	}
	return codedErrorResponse(event, errorCodeDependencyUnavailable, message, true)
}

func addNamedItemErrorResponse(event string, err error) webStruct.UserResponse {
	var constraint *pq.Error
	if errors.As(err, &constraint) && constraint.Code == "23505" {
		return codedErrorResponse(event, errorCodeConflict, "name already exists", false)
	}
	if err != nil {
		if code, _ := classifyOperationError(err.Error()); code == errorCodeConflict {
			return codedErrorResponse(event, errorCodeConflict, err.Error(), false)
		}
	}
	return dependencyErrorResponse(event, err)
}

func configUpdateErrorResponse(event, item string, err error) webStruct.UserResponse {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return dependencyErrorResponse(event, err)
	}
	if errors.Is(err, sql.ErrNoRows) {
		return notFoundResponse(event, item+" not found")
	}
	var constraint *pq.Error
	if errors.As(err, &constraint) && constraint.Code.Class() == "23" {
		if constraint.Code == "23505" {
			return addNamedItemErrorResponse(event, err)
		}
		return invalidRequestResponse(event, "invalid "+item)
	}
	log.Printf("component=configuration operation=%q result=update_failed error_type=%T", event, err)
	return dependencyErrorResponse(event, nil)
}

func invalidRequestResponse(event, message string) webStruct.UserResponse {
	return codedErrorResponse(event, errorCodeInvalidRequest, message, false)
}

func notFoundResponse(event, message string) webStruct.UserResponse {
	return codedErrorResponse(event, errorCodeNotFound, message, false)
}

func operationFailedResponse(event, message string) webStruct.UserResponse {
	return codedErrorResponse(event, errorCodeOperationFailed, message, false)
}

// classifyOperationError gives legacy handlers the same stable wire contract as
// newer handlers while their human-readable error text remains backward compatible.
func classifyOperationError(message string) (string, bool) {
	normalized := strings.ToLower(strings.TrimSpace(message))
	switch {
	case normalized == "":
		return errorCodeInternal, false
	case strings.Contains(normalized, "not found"), strings.Contains(normalized, "not added"):
		return errorCodeNotFound, false
	case strings.Contains(normalized, "already exists"):
		return errorCodeConflict, false
	case normalized == "empty data",
		normalized == "empty command",
		normalized == "empty request",
		normalized == "no id",
		normalized == "no config",
		normalized == "no mandatory params",
		normalized == "unknown command",
		normalized == "unknown config",
		normalized == "wrong usage",
		strings.Contains(normalized, "no enough params"),
		strings.HasPrefix(normalized, "wrong "),
		strings.Contains(normalized, "too many"),
		strings.Contains(normalized, "to many"),
		strings.Contains(normalized, "dynamic variable name"):
		return errorCodeInvalidRequest, false
	default:
		return errorCodeOperationFailed, false
	}
}

func codedErrorResponse(event, code, message string, retryable bool) webStruct.UserResponse {
	if event == "" {
		event = "none"
	}
	return webStruct.UserResponse{
		MessageType: event,
		Error:       message,
		ErrorCode:   code,
		Retryable:   retryable,
	}
}

func successResponse(event string) webStruct.UserResponse {
	return webStruct.UserResponse{MessageType: event}
}

func noAccessResponse() webStruct.UserResponse {
	response := codedErrorResponse("no_access", errorCodePermissionDenied, "access denied", false)
	response.Daemon = daemonCache.Snapshot()
	return response
}

func dataResponse(event string, data interface{}) webStruct.UserResponse {
	return webStruct.UserResponse{Data: data, MessageType: event}
}

func normalizePagination(limit, page int) (int, int) {
	return normalizePaginationWithBounds(limit, page, defaultPageLimit, maxPageLimit)
}

func normalizeConfigPagination(limit, page int) (int, int) {
	return normalizePaginationWithBounds(limit, page, configPageLimit, configMaxLimit)
}

func normalizePaginationWithBounds(limit, page, defaultLimit, maxLimit int) (int, int) {
	if defaultLimit <= 0 {
		defaultLimit = defaultPageLimit
	}
	if maxLimit < defaultLimit {
		maxLimit = defaultLimit
	}
	if limit <= 0 || limit > maxLimit {
		limit = defaultLimit
	}
	if page < 0 {
		page = 0
	}
	return limit, page * limit
}

func hasPagedRequest(request mainStruct.DBRequest) bool {
	return request.Limit != 0 || request.Filters != nil
}

func buildFilteredConfigRequest(base map[string]customorm.FilterFields, request mainStruct.DBRequest) customorm.Filters {
	limit, offset := normalizeConfigPagination(request.Limit, request.Offset)
	fields := make(map[string]customorm.FilterFields, len(base)+len(request.Filters))
	for _, filter := range request.Filters {
		fields[filter.Field] = customorm.FilterFields{
			Flag:     true,
			UseValue: true,
			Value:    filter.FieldValue,
			Operand:  filter.Operand,
		}
	}
	// Parent is fixed by the configuration being read. Apply required filters
	// after request filters and discard the SQL alias for the same parent field.
	if base["Parent"].Flag {
		delete(fields, "parent_id")
	}
	for field, filter := range base {
		fields[field] = filter
	}
	orderFields := append([]string(nil), request.Order.Fields...)
	return customorm.Filters{
		Fields: fields,
		Limit:  limit,
		Offset: offset,
		Order:  customorm.Order{Desc: request.Order.Desc, Fields: orderFields},
	}
}
