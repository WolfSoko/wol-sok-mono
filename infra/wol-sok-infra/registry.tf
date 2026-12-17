# Cloud Run pulls only from Artifact Registry and Docker Hub; Octo STS
# publishes its images on ghcr.io, so this repository proxies it.
resource "google_artifact_registry_repository" "ghcr" {
  repository_id = "ghcr"
  location      = var.region
  format        = "DOCKER"
  mode          = "REMOTE_REPOSITORY"
  description   = "Proxy of ghcr.io for the Octo STS image"

  remote_repository_config {
    docker_repository {
      custom_repository {
        uri = "https://ghcr.io"
      }
    }
  }

  depends_on = [google_project_service.apis]
}
