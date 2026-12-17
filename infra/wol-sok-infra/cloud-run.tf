locals {
  # Cloud Run's deterministic URL; the service's own `uri` would be a cycle.
  sts_domain = "octo-sts-${data.google_project.this.number}.${var.region}.run.app"
  # An app without a key yet is left out, so adding one never stops the service.
  keyed_apps = [for app in var.github_apps : app if app.key_version > 0]
  key_versions = [
    for app in local.keyed_apps :
    "${google_kms_crypto_key.app[app.name].id}/cryptoKeyVersions/${app.key_version}"
  ]
}

# Without a key Octo STS would not start, so the service waits for the first.
resource "google_cloud_run_v2_service" "octo_sts" {
  count = length(local.keyed_apps) > 0 ? 1 : 0

  name     = "octo-sts"
  location = var.region
  # GitHub's runners call it from the internet; it authenticates callers by
  # their OIDC token itself, so no load balancer stands in front of it.
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false

  template {
    service_account = google_service_account.octo_sts.email

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      image = var.image

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true
      }

      env {
        name  = "GITHUB_APP_IDS"
        value = join(",", [for app in local.keyed_apps : app.app_id])
      }
      env {
        name  = "KMS_KEYS"
        value = join(",", local.key_versions)
      }
      env {
        name  = "STS_DOMAIN"
        value = local.sts_domain
      }
      # Every policy names its app: unpinned, the release app could serve it.
      env {
        name  = "OCTOSTS_REQUIRE_APP_PIN"
        value = "true"
      }
      # No policy, in any repository, may trust another issuer.
      env {
        name  = "OCTOSTS_ALLOWED_ISSUERS"
        value = "https://token.actions.githubusercontent.com"
      }
      env {
        name  = "OCTOSTS_OIDC_BLOCK_PRIVATE_IPS"
        value = "true"
      }
    }
  }

  depends_on = [
    google_project_service.apis,
    google_kms_crypto_key_iam_member.signer,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "public" {
  count = length(google_cloud_run_v2_service.octo_sts)

  name     = google_cloud_run_v2_service.octo_sts[0].name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}
