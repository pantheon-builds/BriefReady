"""Project-specific readiness rubrics used by deterministic quality checks."""

CATEGORY_RUBRICS = {
    "web": ["scope", "pages_or_features", "content_and_assets", "responsive_constraints", "acceptance_criteria", "budget", "timeline"],
    "mobile": ["platforms", "core_flows", "content_and_assets", "device_constraints", "acceptance_criteria", "budget", "timeline"],
    "branding": ["brand_scope", "deliverables", "brand_assets", "usage_constraints", "approval_criteria", "budget", "timeline"],
    "saas": ["user_roles", "core_workflows", "integrations", "security_and_constraints", "acceptance_criteria", "budget", "timeline"],
    "unknown": ["project_type", "scope", "deliverables", "constraints", "acceptance_criteria", "budget", "timeline"],
}
