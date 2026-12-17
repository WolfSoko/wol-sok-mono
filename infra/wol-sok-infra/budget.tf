# Guards the design's anti-goal: no cost while idle.
resource "google_billing_budget" "octo_sts" {
  billing_account = var.billing_account
  display_name    = "wol-sok-infra"

  budget_filter {
    projects = ["projects/${data.google_project.this.number}"]
  }

  amount {
    specified_amount {
      currency_code = "EUR"
      units         = "1"
    }
  }

  threshold_rules {
    threshold_percent = 0.5
  }

  threshold_rules {
    threshold_percent = 1.0
  }

  depends_on = [google_project_service.apis]
}
