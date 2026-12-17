locals {
  # Keys exist only for apps that exist; their versions only once imported.
  created_apps = { for app in var.github_apps : app.name => app if app.app_id > 0 }
}

resource "google_kms_key_ring" "octo_sts" {
  name     = "octo-sts"
  location = "global"

  depends_on = [google_project_service.apis]
}

# The app's private key is imported once by hand (README.md); it never
# passes through Terraform or its state.
resource "google_kms_crypto_key" "app" {
  for_each = local.created_apps

  name     = "app-signing-key-${each.value.app_id}"
  key_ring = google_kms_key_ring.octo_sts.id
  purpose  = "ASYMMETRIC_SIGN"

  version_template {
    algorithm = "RSA_SIGN_PKCS1_2048_SHA256"
  }

  import_only                   = true
  skip_initial_version_creation = true

  lifecycle {
    prevent_destroy = true
  }
}
