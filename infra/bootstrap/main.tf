# 블로그 계정의 기초: Terraform 상태 버킷, 월 예산 알림, 도메인 DNS 영역.
# 처음에는 로컬 state로 apply하고, 버킷이 생기면 backend.tf.example을 backend.tf로 바꾼 뒤
# `terraform init -migrate-state -backend-config=backend.hcl`로 옮긴다.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region  = local.site.infra.region
  profile = var.aws_profile
  # 실수로 다른 계정에 적용하지 않도록 허용 계정을 둘 수 있다(local.auto.tfvars).
  allowed_account_ids = var.allowed_account_ids
  default_tags {
    tags = {
      Project   = local.site.infra.name
      ManagedBy = "terraform"
      Stack     = "bootstrap"
    }
  }
}

data "aws_caller_identity" "current" {}

locals {
  site       = jsondecode(file("${path.module}/../../sites/${var.site}/site.config.json"))
  account_id = data.aws_caller_identity.current.account_id
  name       = local.site.infra.name
  domain     = local.site.domain
}

# 설치마다 다른 값(저장소에 두지 않음): local.auto.tfvars (local.auto.tfvars.example 참고)
variable "site" {
  type        = string
  description = "이 계정의 기초 스택을 세운 사이트(sites/<이름>)"
}

variable "aws_profile" {
  type    = string
  default = null
}

variable "allowed_account_ids" {
  type    = list(string)
  default = null
}

variable "alert_email" {
  description = "예산 알림을 받을 메일"
  type        = string
}

variable "mail_forwarding" {
  description = "ImprovMX로 도메인 메일을 받는다(MX·SPF·DMARC 레코드를 만든다)"
  type        = bool
  default     = false
}

variable "monthly_budget_usd" {
  description = "월 예산(달러). 80% 실제 사용, 100% 예상 초과 때 메일"
  type        = string
  default     = "10"
}

# ── Terraform 상태 버킷 ──
resource "aws_s3_bucket" "tfstate" {
  bucket = "${local.name}-tfstate-${local.account_id}"
}

resource "aws_s3_bucket_ownership_controls" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "tfstate" {
  bucket                  = aws_s3_bucket.tfstate.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  rule {
    id     = "expire-old-state-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}

# HTTPS가 아닌 접근은 거부한다.
resource "aws_s3_bucket_policy" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.tfstate.arn, "${aws_s3_bucket.tfstate.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
  depends_on = [aws_s3_bucket_public_access_block.tfstate]
}

# ── 월 예산 알림 ──
resource "aws_budgets_budget" "monthly" {
  name         = "${local.name}-monthly"
  budget_type  = "COST"
  limit_amount = var.monthly_budget_usd
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }
}


output "state_bucket" {
  value = aws_s3_bucket.tfstate.bucket
}

# ───────── 사이트 도메인(site.config.json의 domain). DNS는 여기서 관리 ─────────
# 도메인을 산 곳(등록 업체)의 네임서버를 아래 출력(quest_name_servers) 4개로 바꿔야 동작한다.
resource "aws_route53_zone" "quest" {
  name    = local.domain
  comment = "${local.site.name} 블로그 본 도메인"
}

# 메일(선택): 받기만 한다(ImprovMX가 지정한 주소를 개인 메일함으로 전달). 이 도메인에서 직접 보내는 메일은 없다.
resource "aws_route53_record" "quest_mx" {
  count   = var.mail_forwarding ? 1 : 0
  zone_id = aws_route53_zone.quest.zone_id
  name    = local.domain
  type    = "MX"
  ttl     = 3600
  records = ["10 mx1.improvmx.com", "20 mx2.improvmx.com"]
}

# SPF: ImprovMX(전달·답장 SMTP)만 이 도메인 이름으로 보낼 수 있다
resource "aws_route53_record" "quest_txt" {
  count   = var.mail_forwarding ? 1 : 0
  zone_id = aws_route53_zone.quest.zone_id
  name    = local.domain
  type    = "TXT"
  ttl     = 3600
  records = ["v=spf1 include:spf.improvmx.com -all"]
  lifecycle { ignore_changes = [records] } # Search Console 확인 값 등은 CLI로 덧붙인다
}

# DMARC: SPF·DKIM을 통과하지 못한 이 도메인 이름의 메일은 받는 쪽에서 거절(사칭 방지)
resource "aws_route53_record" "quest_dmarc" {
  count   = var.mail_forwarding ? 1 : 0
  zone_id = aws_route53_zone.quest.zone_id
  name    = "_dmarc.${local.domain}"
  type    = "TXT"
  ttl     = 3600
  records = ["v=DMARC1; p=reject; adkim=r; aspf=r"]
}

output "quest_zone_id" {
  value = aws_route53_zone.quest.zone_id
}

output "quest_name_servers" {
  value = aws_route53_zone.quest.name_servers
}

moved {
  from = aws_route53_record.quest_mx
  to   = aws_route53_record.quest_mx[0]
}

moved {
  from = aws_route53_record.quest_txt
  to   = aws_route53_record.quest_txt[0]
}

moved {
  from = aws_route53_record.quest_dmarc
  to   = aws_route53_record.quest_dmarc[0]
}
