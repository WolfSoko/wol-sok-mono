terraform {
  required_version = ">= 1.17.0, < 2.0.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = ">= 8.12.0, < 9.0.0"
    }
  }

  # Created by tools/infra/wol-sok-infra-bootstrap.mjs.
  backend "gcs" {
    bucket = "wol-sok-infra-tfstate"
    prefix = "octo-sts"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region

  # The Billing Budget API bills its quota to a project, which a user's
  # application default credentials do not name by themselves.
  user_project_override = true
  billing_project       = var.project_id
}

data "google_project" "this" {
  project_id = var.project_id
}
