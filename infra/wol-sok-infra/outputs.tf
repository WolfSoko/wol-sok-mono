output "sts_domain" {
  description = "Host of the token service: octo-sts/action's `domain`, and the audience of the OIDC token."
  value       = local.sts_domain
}

output "service_url" {
  description = "URL of the Cloud Run service, once it exists."
  value       = one(google_cloud_run_v2_service.octo_sts[*].uri)
}
