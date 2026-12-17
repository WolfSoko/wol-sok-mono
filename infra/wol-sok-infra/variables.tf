variable "project_id" {
  description = "The project that runs the token service."
  type        = string
}

variable "region" {
  description = "Region of the Cloud Run service and the image registry."
  type        = string
}

variable "billing_account" {
  description = "Billing account the budget watches (without the billingAccounts/ prefix)."
  type        = string
}

variable "image" {
  description = "The Octo STS image, through the ghcr remote repository, pinned by digest."
  type        = string
}

variable "github_apps" {
  description = "The GitHub Apps the service signs for: app_id 0 until the app exists, key_version 0 until its key is imported."
  type = list(object({
    name        = string
    app_id      = number
    key_version = number
  }))

  validation {
    condition     = length(distinct([for app in var.github_apps : app.name])) == length(var.github_apps)
    error_message = "App names must be unique."
  }

  validation {
    condition     = alltrue([for app in var.github_apps : app.key_version == 0 || app.app_id > 0])
    error_message = "An app needs its app_id before a key_version."
  }
}
