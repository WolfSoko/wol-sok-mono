resource "google_service_account" "octo_sts" {
  account_id   = "octo-sts"
  display_name = "Octo STS token service"

  depends_on = [google_project_service.apis]
}

# Signing only, and only with the apps' keys.
resource "google_kms_crypto_key_iam_member" "signer" {
  for_each = google_kms_crypto_key.app

  crypto_key_id = each.value.id
  role          = "roles/cloudkms.signer"
  member        = google_service_account.octo_sts.member
}

resource "google_project_iam_member" "log_writer" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = google_service_account.octo_sts.member
}
